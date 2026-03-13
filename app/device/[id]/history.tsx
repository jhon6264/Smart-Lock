import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDeviceDetails } from "@/contexts/DeviceDetailsContext";
import { useDevices } from "@/contexts/DevicesContext";
import {
  apBaseUrl,
  getHistory,
  getStatus,
  HistoryItem,
  lanBaseUrl,
} from "@/lib/smartlock-api";
import {
  getStoredActionsForDevice,
  getStoredSessionsForDevice,
  StoredHistoryAction,
  StoredHistorySession,
  upsertDeviceHistorySession,
} from "@/lib/storage";
import { COLORS } from "@/lib/theme";

type ModalState = {
  visible: boolean;
  title: string;
  message: string;
};

type FilterKey = "today" | "last7" | "last30";

type RenderItem =
  | {
      kind: "action";
      id: string;
      action: StoredHistoryAction;
    }
  | {
      kind: "session";
      id: string;
      session: StoredHistorySession;
    };

const AUTO_REFRESH_MS = 5000;

function HistorySkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={styles.skeletonChipRow}>
        <View style={styles.skeletonChip} />
        <View style={styles.skeletonChip} />
        <View style={styles.skeletonChip} />
      </View>
      <View style={[styles.skeletonCard, { height: 88 }]} />
      <View style={[styles.skeletonCard, { height: 88 }]} />
      <View style={[styles.skeletonCard, { height: 88 }]} />
    </View>
  );
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return date.toLocaleString();
}

function isWithinFilter(dateIso: string, filter: FilterKey) {
  const now = new Date();
  const date = new Date(dateIso);

  if (filter === "today") {
    return (
      now.getFullYear() === date.getFullYear() &&
      now.getMonth() === date.getMonth() &&
      now.getDate() === date.getDate()
    );
  }

  const diffMs = now.getTime() - date.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  if (filter === "last7") return diffDays <= 7;
  return diffDays <= 30;
}

function getActionVisual(action: StoredHistoryAction) {
  if (action.color === "green") {
    return {
      icon: "lock-open-variant-outline" as const,
      color: COLORS.ok,
    };
  }

  if (action.color === "red") {
    return {
      icon:
        action.type === "pin-change"
          ? ("form-textbox-password" as const)
          : ("lock-outline" as const),
      color: COLORS.danger,
    };
  }

  return {
    icon: "history" as const,
    color: COLORS.muted,
  };
}

function getLogVisual(message: string) {
  const upper = message.toUpperCase();

  if (upper.includes("UNLOCK")) {
    return { icon: "lock-open-variant-outline" as const, color: COLORS.ok };
  }
  if (upper.includes("LOCK")) {
    return { icon: "lock-outline" as const, color: COLORS.danger };
  }
  if (upper.includes("WIFI")) {
    return { icon: "wifi" as const, color: COLORS.ok };
  }
  if (upper.includes("PAIR")) {
    return { icon: "cellphone-link" as const, color: COLORS.text };
  }
  if (upper.includes("PIN")) {
    return { icon: "form-textbox-password" as const, color: COLORS.danger };
  }
  if (upper.includes("RESET")) {
    return { icon: "restart" as const, color: COLORS.danger };
  }
  if (upper.includes("BLOCK")) {
    return { icon: "alert-outline" as const, color: COLORS.danger };
  }

  return { icon: "history" as const, color: COLORS.muted };
}

export default function DeviceHistoryScreen() {
  const { device } = useDeviceDetails();
  const { updateDevice } = useDevices();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sessions, setSessions] = useState<StoredHistorySession[]>([]);
  const [actions, setActions] = useState<StoredHistoryAction[]>([]);
  const [expandedSessionIds, setExpandedSessionIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<FilterKey>("today");
  const [modalState, setModalState] = useState<ModalState>({
    visible: false,
    title: "",
    message: "",
  });

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastStaIpRef = useRef<string>("");
  const modalVisibleRef = useRef(false);
  const lastShownErrorKeyRef = useRef<string>("");

  const showModal = useCallback((title: string, message: string) => {
    const errorKey = `${title}::${message}`;

    if (modalVisibleRef.current) {
      return;
    }

    if (lastShownErrorKeyRef.current === errorKey) {
      return;
    }

    modalVisibleRef.current = true;
    lastShownErrorKeyRef.current = errorKey;

    setModalState({
      visible: true,
      title,
      message,
    });
  }, []);

  const hideModal = useCallback(() => {
    modalVisibleRef.current = false;
    setModalState((prev) => ({ ...prev, visible: false }));
  }, []);

  const clearErrorLatch = useCallback(() => {
    lastShownErrorKeyRef.current = "";
  }, []);

  const resolveBestBaseUrl = useCallback(async () => {
    if (!device) return "";

    const candidates = [
      device.baseUrl?.trim(),
      lastStaIpRef.current ? lanBaseUrl(lastStaIpRef.current) : "",
      apBaseUrl(),
    ].filter(Boolean) as string[];

    const uniqueCandidates = [...new Set(candidates)];
    let lastError: any = null;

    for (const baseUrl of uniqueCandidates) {
      try {
        const status = await getStatus(baseUrl, device.deviceKey);
        const nextBaseUrl =
          status.connected && status.sta_ip?.trim()
            ? lanBaseUrl(status.sta_ip)
            : apBaseUrl();

        if (status.sta_ip?.trim()) {
          lastStaIpRef.current = status.sta_ip;
        }

        if (nextBaseUrl !== device.baseUrl) {
          await updateDevice(device.id, {
            baseUrl: nextBaseUrl,
            lastSeenAt: new Date().toISOString(),
          });
        } else {
          await updateDevice(device.id, {
            lastSeenAt: new Date().toISOString(),
          });
        }

        return nextBaseUrl;
      } catch (error: any) {
        lastError = error;
      }
    }

    throw lastError || new Error("Failed to resolve device connection.");
  }, [device, updateDevice]);

  const loadLocalHistory = useCallback(async () => {
    if (!device) return;

    const [storedSessions, storedActions] = await Promise.all([
      getStoredSessionsForDevice(device.id),
      getStoredActionsForDevice(device.id),
    ]);

    setSessions(storedSessions);
    setActions(storedActions);
  }, [device]);

  const loadLogs = useCallback(
    async (options?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!device) return;

      const silent = options?.silent ?? false;
      const isRefresh = options?.isRefresh ?? false;

      if (!silent && !isRefresh) {
        setLoading(true);
      }
      if (isRefresh) {
        setRefreshing(true);
      }

      try {
        const effectiveBaseUrl = await resolveBestBaseUrl();
        const result: HistoryItem[] = await getHistory(
          effectiveBaseUrl,
          device.deviceKey,
        );
        await upsertDeviceHistorySession(device.id, result);
        await loadLocalHistory();

        clearErrorLatch();
      } catch (error: any) {
        await loadLocalHistory();

        if (!silent) {
          showModal(
            "History Error",
            error?.message || "Failed to load history.",
          );
        }
      } finally {
        if (!silent && !isRefresh) {
          setLoading(false);
        }
        if (isRefresh) {
          setRefreshing(false);
        }
      }
    },
    [clearErrorLatch, device, loadLocalHistory, resolveBestBaseUrl, showModal],
  );

  useEffect(() => {
    if (!device) return;
    loadLogs();
  }, [device?.id, loadLogs]);

  useEffect(() => {
    if (!device) return;

    pollingRef.current = setInterval(() => {
      loadLogs({ silent: true });
    }, AUTO_REFRESH_MS);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [device?.id, loadLogs]);

  const items = useMemo<RenderItem[]>(() => {
    const filteredSessions = sessions.filter((session) =>
      isWithinFilter(session.recordedAt, filter),
    );
    const filteredActions = actions.filter((action) =>
      isWithinFilter(action.recordedAt, filter),
    );

    const merged: RenderItem[] = [
      ...filteredActions.map((action) => ({
        kind: "action" as const,
        id: action.id,
        action,
      })),
      ...filteredSessions.map((session) => ({
        kind: "session" as const,
        id: session.id,
        session,
      })),
    ];

    return merged.sort((a, b) => {
      const aDate =
        a.kind === "action" ? a.action.recordedAt : a.session.recordedAt;
      const bDate =
        b.kind === "action" ? b.action.recordedAt : b.session.recordedAt;

      return new Date(bDate).getTime() - new Date(aDate).getTime();
    });
  }, [actions, filter, sessions]);

  const toggleSession = useCallback((sessionId: string) => {
    setExpandedSessionIds((prev) =>
      prev.includes(sessionId)
        ? prev.filter((id) => id !== sessionId)
        : [...prev, sessionId],
    );
  }, []);

  if (!device) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText>Device not found.</ThemedText>
      </ThemedView>
    );
  }

  if (loading && items.length === 0) {
    return (
      <ThemedView style={styles.container}>
        <HistorySkeleton />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadLogs({ isRefresh: true })}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.filterRow}>
          <Pressable
            style={[
              styles.filterChip,
              filter === "today" && styles.filterChipActive,
            ]}
            onPress={() => setFilter("today")}
          >
            <ThemedText
              style={[
                styles.filterChipText,
                filter === "today" && styles.filterChipTextActive,
              ]}
            >
              Today
            </ThemedText>
          </Pressable>

          <Pressable
            style={[
              styles.filterChip,
              filter === "last7" && styles.filterChipActive,
            ]}
            onPress={() => setFilter("last7")}
          >
            <ThemedText
              style={[
                styles.filterChipText,
                filter === "last7" && styles.filterChipTextActive,
              ]}
            >
              Last 7 Days
            </ThemedText>
          </Pressable>

          <Pressable
            style={[
              styles.filterChip,
              filter === "last30" && styles.filterChipActive,
            ]}
            onPress={() => setFilter("last30")}
          >
            <ThemedText
              style={[
                styles.filterChipText,
                filter === "last30" && styles.filterChipTextActive,
              ]}
            >
              Last Month
            </ThemedText>
          </Pressable>
        </View>

        {items.length === 0 ? (
          <View style={styles.emptyCard}>
            <MaterialCommunityIcons
              name="history"
              size={24}
              color={COLORS.muted}
            />
            <ThemedText style={styles.emptyTitle}>No History Yet</ThemedText>
            <ThemedText style={styles.emptyText}>
              Device sessions and app actions will appear here.
            </ThemedText>
          </View>
        ) : null}

        {items.map((item) => {
          if (item.kind === "action") {
            const visual = getActionVisual(item.action);

            return (
              <View key={item.id} style={styles.actionCard}>
                <View style={styles.actionLeft}>
                  <View
                    style={[
                      styles.iconWrap,
                      {
                        borderColor: visual.color,
                        backgroundColor: COLORS.inputBg,
                      },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={visual.icon}
                      size={20}
                      color={visual.color}
                    />
                  </View>

                  <View style={styles.actionTextWrap}>
                    <ThemedText
                      style={[styles.actionTitle, { color: visual.color }]}
                    >
                      {item.action.title}
                    </ThemedText>
                    <ThemedText style={styles.actionDate}>
                      {formatDateTime(item.action.recordedAt)}
                    </ThemedText>
                  </View>
                </View>
              </View>
            );
          }

          const sessionExpanded = expandedSessionIds.includes(item.session.id);

          return (
            <View key={item.id} style={styles.sessionCard}>
              <Pressable
                style={styles.sessionHeader}
                onPress={() => toggleSession(item.session.id)}
              >
                <View style={styles.sessionTextWrap}>
                  <ThemedText style={styles.sessionTitle}>
                    Session {item.session.sessionNumber}
                  </ThemedText>
                  <ThemedText style={styles.sessionDate}>
                    {formatDateTime(item.session.recordedAt)}
                  </ThemedText>
                </View>

                <MaterialCommunityIcons
                  name={sessionExpanded ? "chevron-up" : "chevron-down"}
                  size={22}
                  color={COLORS.text}
                />
              </Pressable>

              {sessionExpanded ? (
                <ScrollView
                  style={styles.sessionLogsScroller}
                  contentContainerStyle={styles.sessionLogsContent}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator
                >
                  {item.session.logs.map((log, index) => {
                    const visual = getLogVisual(log.msg);

                    return (
                      <View
                        key={`${item.session.id}-${index}`}
                        style={styles.logRow}
                      >
                        <MaterialCommunityIcons
                          name={visual.icon}
                          size={18}
                          color={visual.color}
                        />

                        <View style={styles.logTextWrap}>
                          <ThemedText style={styles.logMsg}>
                            {log.msg}
                          </ThemedText>
                          <ThemedText style={styles.logTime}>
                            {log.time}
                          </ThemedText>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <Modal
        transparent
        visible={modalState.visible}
        animationType="fade"
        onRequestClose={hideModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ThemedText style={styles.modalTitle}>
              {modalState.title}
            </ThemedText>
            <ThemedText style={styles.modalMessage}>
              {modalState.message}
            </ThemedText>

            <Pressable style={styles.modalButton} onPress={hideModal}>
              <ThemedText style={styles.modalButtonText}>Okay</ThemedText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.bg,
  },
  content: {
    gap: 12,
    padding: 16,
    paddingBottom: 32,
  },

  filterRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  filterChipActive: {
    borderColor: COLORS.text,
    backgroundColor: COLORS.inputBg,
  },
  filterChipText: {
    color: COLORS.muted,
    fontWeight: "700",
    fontSize: 13,
  },
  filterChipTextActive: {
    color: COLORS.text,
  },

  actionCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
  },
  actionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  actionTextWrap: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  actionDate: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },

  sessionCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  sessionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sessionTextWrap: {
    flex: 1,
  },
  sessionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },
  sessionDate: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },
  sessionLogsScroller: {
    maxHeight: 220,
  },
  sessionLogsContent: {
    gap: 10,
    paddingTop: 2,
    paddingRight: 4,
  },
  logRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: COLORS.inputBg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  logTextWrap: {
    flex: 1,
  },
  logMsg: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
  },
  logTime: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 4,
  },

  emptyCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  emptyText: {
    color: COLORS.muted,
    textAlign: "center",
    lineHeight: 20,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: COLORS.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
  },
  modalButton: {
    marginTop: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  modalButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 15,
  },

  skeletonWrap: {
    padding: 16,
    gap: 12,
  },
  skeletonChipRow: {
    flexDirection: "row",
    gap: 10,
  },
  skeletonChip: {
    width: 92,
    height: 40,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    opacity: 0.8,
  },
  skeletonCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    opacity: 0.8,
  },
});
