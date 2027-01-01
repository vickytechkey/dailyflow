import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { AiAttachment, applyChatCommand, callDirectAi, localGoalBreakdown, localPrioritize } from './src/ai';
import { pullSync, pushSync } from './src/sync';
import { THEMES, WALLPAPERS } from './src/themes';
import {
  AiProvider,
  ChatMessage,
  Goal,
  LocalAiConfig,
  Priority,
  Recurrence,
  SyncSettings,
  Task,
  TimeBucket,
} from './src/types';

type Tab = 'today' | 'goals' | 'review' | 'chat' | 'settings';

const TODAY = new Date().toISOString().slice(0, 10);

export default function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [themeId, setThemeId] = useState<number>(11);
  const [wallpaperId, setWallpaperId] = useState<string>('none');
  const [contextNote, setContextNote] = useState('');
  const [availableHours] = useState(8);
  const realisticAvgHrs = 4.5;

  const [tasks, setTasks] = useState<Task[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [selectedReviewIds, setSelectedReviewIds] = useState<Record<string, boolean>>({});

  const [newTitle, setNewTitle] = useState('');
  const [selectedDate, setSelectedDate] = useState(TODAY);
  const [selectedTime, setSelectedTime] = useState('');
  const [autoPrioritize, setAutoPrioritize] = useState(true);
  const [recurrence, setRecurrence] = useState<Recurrence>('none');

  const [goalInput, setGoalInput] = useState('');
  const [goalSituation, setGoalSituation] = useState('');
  const [suggestedTasks, setSuggestedTasks] = useState<Array<{ title: string; priority: Priority; estimatedMinutes: number; bucket: TimeBucket; checked: boolean }>>([]);

  const [chatInput, setChatInput] = useState('');
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [messages, setMessages] = useState<Array<ChatMessage & { pendingActions?: Array<{ id?: string; title?: string; bucket?: TimeBucket; priority?: Priority; scheduled_start?: string; estimated_minutes?: number }>; proposalStatus?: 'pending' | 'applied' | 'dismissed' }>>([]);

  const pickImage = async (useCamera: boolean) => {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return showToast(useCamera ? 'Camera permission denied' : 'Gallery permission denied');
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.6 });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        setAttachments((prev) => [
          ...prev,
          { name: asset.fileName || (useCamera ? 'camera-photo.jpg' : 'image.jpg'), mimeType: asset.mimeType || 'image/jpeg', base64: asset.base64 || undefined },
        ]);
        showToast(useCamera ? 'Photo attached' : 'Image attached');
      }
    } catch {
      showToast('Could not open image picker');
    }
  };

  const pickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        setAttachments((prev) => [
          ...prev,
          { name: asset.name, mimeType: asset.mimeType || 'application/octet-stream' },
        ]);
        showToast(`Attached: ${asset.name}`);
      }
    } catch {
      showToast('Could not open file picker');
    }
  };

  const [syncSettings, setSyncSettings] = useState<SyncSettings>({
    cloudBackupEnabled: false,
    serverUrl: 'https://vignest.digihox.in',
    authToken: '',
    lastSyncedAt: null,
  });
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'offline'>('local');

  const [aiConfig, setAiConfig] = useState<LocalAiConfig>({
    activeProvider: 'google',
    googleKey: '',
    openaiKey: '',
    anthropicKey: '',
  });
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [bridgeToken, setBridgeToken] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [thinkingEffort, setThinkingEffort] = useState<'off' | 'low' | 'medium' | 'high'>('low');
  const [availableModels, setAvailableModels] = useState<Record<AiProvider, string[]>>({
    google: [],
    openai: [],
    anthropic: [],
  });

  const fetchModelsFromKey = async () => {
    const key = aiConfig.googleKey.trim();
    if (!key) return showToast('Enter a Google API key first');
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
      const data = await res.json();
      if (data?.models?.length) {
        const names: string[] = data.models
          .map((m: { name?: string }) => (m.name || '').replace(/^models\//, ''))
          .filter((n: string) => n && !n.includes('tts') && !n.includes('image'))
          .slice(0, 12);
        if (names.length) {
          setAvailableModels((prev) => ({ ...prev, google: names }));
          if (!names.includes(selectedModel)) setSelectedModel(names[0]);
          showToast(`Loaded ${names.length} models from key`);
          return;
        }
      }
      showToast('No models returned for key');
    } catch {
      showToast('Failed to fetch models');
    }
  };

  const fetchBridgeModels = async () => {
    try {
      const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/api/models`, {
        headers: bridgeToken ? { Authorization: `Bearer ${bridgeToken}` } : {},
      });
      const data = await res.json();
      if (data?.ok && data?.models) {
        setAvailableModels(data.models);
        const list = data.models[aiConfig.activeProvider];
        if (list?.length) setSelectedModel(list[0]);
        showToast('Loaded models from bridge');
      }
    } catch {
      showToast('Bridge unreachable');
    }
  };

  const [toast, setToast] = useState<string | null>(null);
  const theme = useMemo(() => THEMES.find((t) => t.id === themeId) || THEMES[10], [themeId]);
  const wallpaper = useMemo(() => WALLPAPERS.find((w) => w.id === wallpaperId) || WALLPAPERS[0], [wallpaperId]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  const triggerPull = async (forceFull = true) => {
    if (!syncSettings.cloudBackupEnabled) return;
    setSyncStatus('syncing');
    const res = await pullSync(syncSettings, forceFull);
    if (res.ok) {
      if (res.tasks?.length) setTasks(res.tasks);
      if (res.goals?.length) setGoals(res.goals);
      setSyncSettings((s) => ({ ...s, lastSyncedAt: res.serverTime || new Date().toISOString() }));
      setSyncStatus('synced');
      showToast(`Pulled ${res.tasks?.length ?? 0} task(s) from server`);
    } else {
      setSyncStatus('offline');
    }
  };

  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [savedPrefs, gKey, oKey, aKey, bTok] = await Promise.all([
          AsyncStorage.getItem('dayflow_prefs_v1'),
          SecureStore.getItemAsync('dayflow_google_key'),
          SecureStore.getItemAsync('dayflow_openai_key'),
          SecureStore.getItemAsync('dayflow_anthropic_key'),
          SecureStore.getItemAsync('dayflow_bridge_token'),
        ]);
        if (savedPrefs) {
          const p = JSON.parse(savedPrefs);
          if (typeof p.themeId === 'number') setThemeId(p.themeId);
          if (typeof p.wallpaperId === 'string') setWallpaperId(p.wallpaperId);
          if (typeof p.selectedModel === 'string') setSelectedModel(p.selectedModel);
          if (p.thinkingEffort) setThinkingEffort(p.thinkingEffort);
          if (typeof p.bridgeUrl === 'string') setBridgeUrl(p.bridgeUrl);
          if (p.availableModels) setAvailableModels(p.availableModels);
          if (p.syncSettings) setSyncSettings(p.syncSettings);
          if (Array.isArray(p.tasks)) setTasks(p.tasks);
          if (Array.isArray(p.goals)) setGoals(p.goals);
          if (typeof p.contextNote === 'string') setContextNote(p.contextNote);
          if (p.activeProvider) setAiConfig((c) => ({ ...c, activeProvider: p.activeProvider }));
        }
        setAiConfig((c) => ({
          ...c,
          googleKey: gKey || '',
          openaiKey: oKey || '',
          anthropicKey: aKey || '',
        }));
        if (bTok) setBridgeToken(bTok);
      } catch {
        // Ignore storage read errors on first launch
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const prefs = {
      themeId,
      wallpaperId,
      selectedModel,
      thinkingEffort,
      bridgeUrl,
      availableModels,
      syncSettings,
      tasks,
      goals,
      contextNote,
      activeProvider: aiConfig.activeProvider,
    };
    AsyncStorage.setItem('dayflow_prefs_v1', JSON.stringify(prefs)).catch(() => {});
  }, [hydrated, themeId, wallpaperId, selectedModel, thinkingEffort, bridgeUrl, availableModels, syncSettings, tasks, goals, contextNote, aiConfig.activeProvider]);

  useEffect(() => {
    if (!hydrated) return;
    SecureStore.setItemAsync('dayflow_google_key', aiConfig.googleKey || '').catch(() => {});
    SecureStore.setItemAsync('dayflow_openai_key', aiConfig.openaiKey || '').catch(() => {});
    SecureStore.setItemAsync('dayflow_anthropic_key', aiConfig.anthropicKey || '').catch(() => {});
    SecureStore.setItemAsync('dayflow_bridge_token', bridgeToken || '').catch(() => {});
  }, [hydrated, aiConfig.googleKey, aiConfig.openaiKey, aiConfig.anthropicKey, bridgeToken]);

  useEffect(() => {
    if (syncSettings.cloudBackupEnabled) {
      triggerPull();
    }
  }, [syncSettings.cloudBackupEnabled]);

  const triggerSync = async (nextTasks = tasks, nextGoals = goals) => {
    if (!syncSettings.cloudBackupEnabled) {
      setSyncStatus('local');
      return;
    }
    setSyncStatus('syncing');
    const res = await pushSync(syncSettings, nextGoals, nextTasks);
    if (res.ok) {
      setSyncStatus('synced');
      setSyncSettings((s) => ({ ...s, lastSyncedAt: res.serverTime || new Date().toISOString() }));
    } else {
      setSyncStatus('offline');
    }
  };

  const activeTasks = useMemo(() => tasks.filter((t) => !t.deleted_at), [tasks]);
  const todayTasks = useMemo(() => activeTasks.filter((t) => t.date === TODAY), [activeTasks]);
  const previousUncompleted = useMemo(
    () => activeTasks.filter((t) => t.date < TODAY && t.status !== 'done' && t.status !== 'dropped' && !t.is_break),
    [activeTasks]
  );
  const previousCompletedCount = useMemo(
    () => activeTasks.filter((t) => t.date < TODAY && t.status === 'done' && !t.is_break).length,
    [activeTasks]
  );
  const upcomingCount = activeTasks.filter((t) => t.date > TODAY).length;
  const trashCount = useMemo(() => tasks.filter((t) => !!t.deleted_at).length, [tasks]);
  const totalMins = useMemo(() => todayTasks.reduce((s, t) => s + t.estimated_minutes, 0), [todayTasks]);
  const totalHrs = totalMins / 60;
  const doneCount = todayTasks.filter((t) => t.status === 'done' && !t.is_break).length;
  const openCount = todayTasks.filter((t) => t.status !== 'done' && !t.is_break).length;

  const top3 = useMemo(() => {
    const order: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...todayTasks].filter((t) => !t.is_break).sort((a, b) => order[a.priority] - order[b.priority]).slice(0, 3);
  }, [todayTasks]);

  const addTask = () => {
    const title = newTitle.trim();
    if (!title) return;
    const ai = autoPrioritize
      ? localPrioritize(title, contextNote)
      : { priority: 'medium' as Priority, reason: 'Added manually', estimatedMinutes: 30, bucket: 'afternoon' as TimeBucket };
    const now = new Date().toISOString();
    const next: Task = {
      id: `t-${Date.now()}`,
      user_id: 'default',
      title,
      description: '',
      date: selectedDate.trim() || TODAY,
      time_bucket: ai.bucket,
      scheduled_start: selectedTime.trim() || null,
      estimated_minutes: ai.estimatedMinutes,
      priority: ai.priority,
      priority_reason: ai.reason,
      status: 'todo',
      position: tasks.length,
      goal_id: null,
      recurrence,
      is_break: false,
      original_date: selectedDate.trim() || TODAY,
      rollover_count: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    const nextList = [...tasks, next];
    setTasks(nextList);
    setNewTitle('');
    setSelectedTime('');
    triggerSync(nextList);
    showToast(`Added (${ai.priority})`);
  };

  const addBreak = () => {
    const now = new Date().toISOString();
    const brk: Task = {
      id: `b-${Date.now()}`,
      user_id: 'default',
      title: '☕ Short Break / Recharge',
      description: '',
      date: TODAY,
      time_bucket: 'afternoon',
      scheduled_start: null,
      estimated_minutes: 15,
      priority: 'low',
      priority_reason: 'Recovery block between tasks',
      status: 'todo',
      position: tasks.length,
      goal_id: null,
      recurrence: 'none',
      is_break: true,
      original_date: TODAY,
      rollover_count: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    const nextList = [...tasks, brk];
    setTasks(nextList);
    triggerSync(nextList);
    showToast('Added 15m break');
  };

  const toggleTask = (id: string) => {
    const now = new Date().toISOString();
    const nextList = tasks.map((t) => (t.id === id ? { ...t, status: t.status === 'done' ? ('todo' as const) : ('done' as const), updated_at: now } : t));
    setTasks(nextList);
    triggerSync(nextList);
  };

  const softDeleteTask = (id: string) => {
    const now = new Date().toISOString();
    const nextList = tasks.map((t) => (t.id === id ? { ...t, deleted_at: now, updated_at: now } : t));
    setTasks(nextList);
    triggerSync(nextList);
    showToast('Moved to Trash (soft deleted)');
  };

  const softDeleteGoal = (id: string) => {
    const now = new Date().toISOString();
    const nextGoals = goals.map((g) => (g.id === id ? { ...g, deleted_at: now, updated_at: now } : g));
    setGoals(nextGoals);
    triggerSync(tasks, nextGoals);
    showToast('Goal moved to Trash (soft deleted)');
  };

  const restoreAllTrash = () => {
    const now = new Date().toISOString();
    const nextList = tasks.map((t) => (t.deleted_at ? { ...t, deleted_at: null, updated_at: now } : t));
    const nextGoals = goals.map((g) => (g.deleted_at ? { ...g, deleted_at: null, updated_at: now } : g));
    setTasks(nextList);
    setGoals(nextGoals);
    triggerSync(nextList, nextGoals);
    showToast('Restored deleted items');
  };

  const splitTask = (id: string) => {
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const orig = tasks[idx];
    const half = Math.max(10, Math.round(orig.estimated_minutes / 2));
    const now = new Date().toISOString();
    const nextList = [...tasks];
    nextList.splice(
      idx,
      1,
      { ...orig, id: `${orig.id}-a`, title: `${orig.title} (Step 1)`, estimated_minutes: half, rollover_count: 0, priority_reason: 'Auto-split first step', updated_at: now },
      { ...orig, id: `${orig.id}-b`, title: `${orig.title} (Step 2)`, estimated_minutes: half, rollover_count: 0, priority_reason: 'Auto-split follow-through', updated_at: now }
    );
    setTasks(nextList);
    triggerSync(nextList);
    showToast('Split into 2 smaller steps');
  };

  const handleSendChat = async (preset?: string) => {
    const text = (preset ?? chatInput).trim();
    if (!text) return;
    setChatInput('');
    const lower = text.toLowerCase();
    const isCommand =
      /^(reorder|mark |move |schedule |delete |remove |add )/.test(lower);

    if (isCommand) {
      const before = tasks.map((t) => ({ ...t }));
      const result = applyChatCommand(text, tasks, TODAY);
      setTasks(result.nextTasks);
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content: text, created_at: new Date().toISOString() },
        { id: `a-${Date.now() + 1}`, role: 'assistant', content: result.reply, receipt: { label: result.label, before }, created_at: new Date().toISOString() },
      ]);
      triggerSync(result.nextTasks);
      return;
    }

    // Casual conversation mode: talk naturally and suggest actionable outcomes
    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: userMsgId, role: 'user', content: text, created_at: new Date().toISOString() }]);

    const summary = todayTasks.length
      ? todayTasks.map((t) => `- ${t.title} (${t.priority}, ${t.status}, ${t.time_bucket}${t.scheduled_start ? ' ' + t.scheduled_start : ''})`).join('\n')
      : '(no tasks for today yet)';
    const recentHistory = messages
      .slice(-10)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n');
    const prompt = `You are DayFlow AI, a warm, concise daily planning assistant. The user is chatting casually.
Today's context: ${contextNote || 'none'}
Current tasks for today:
${summary}

Recent conversation:
${recentHistory || '(none)'}

User says: "${text}"
Relate past conversation and current tasks where helpful. Reply conversationally in 2-4 sentences.
IMPORTANT: Whenever the user shares their current situation or asks to plan, re-order, or re-schedule tasks, explain your suggestion clearly and append a single JSON block at the very end in this exact format so the app can ask for the user's APPROVAL before applying it:
\`\`\`json
{"actions":[{"title":"Exact existing or new task title","bucket":"morning","priority":"high","scheduled_start":"09:30","estimated_minutes":30}]}
\`\`\`
Valid buckets: morning, afternoon, evening. Valid priorities: critical, high, medium, low. Do NOT claim the changes are already applied — tell the user to tap Approve to apply them.`;

    const currentAttachments = [...attachments];
    setAttachments([]);
    const aiRes = await callDirectAi(aiConfig, prompt, selectedModel, thinkingEffort, currentAttachments);
    let replyText =
      aiRes.text?.trim() ||
      (aiRes.error
        ? `AI error (${selectedModel}): ${aiRes.error}`
        : `I heard you! You currently have ${todayTasks.length} task(s) planned today.`);

    let pendingActions: Array<{ title?: string; bucket?: TimeBucket; priority?: Priority; scheduled_start?: string; estimated_minutes?: number }> | undefined;
    const jsonMatch = replyText.match(/```json\s*([\s\S]*?)```/i);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        const actions = Array.isArray(parsed?.actions) ? parsed.actions : [];
        if (actions.length > 0) {
          pendingActions = actions.filter((a: { title?: string }) => a?.title && typeof a.title === 'string');
        }
        replyText = replyText.replace(/```json\s*[\s\S]*?```/i, '').trim();
      } catch {
        // Keep raw reply if JSON parsing fails
      }
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: replyText,
        pendingActions,
        proposalStatus: pendingActions?.length ? 'pending' : undefined,
        created_at: new Date().toISOString(),
      },
    ]);
  };

  const approveProposal = (msgId: string) => {
    const target = messages.find((m) => m.id === msgId);
    if (!target?.pendingActions?.length || target.proposalStatus !== 'pending') return;
    const before = tasks.map((t) => ({ ...t }));
    const now = new Date().toISOString();
    const nextTasks = tasks.map((t) => ({ ...t }));
    let updated = 0;
    let added = 0;

    target.pendingActions.forEach((a, i) => {
      if (!a.title) return;
      const match = nextTasks.find(
        (t) => !t.deleted_at && t.date === TODAY && t.title.toLowerCase() === a.title!.trim().toLowerCase()
      );
      const bucket = (['morning', 'afternoon', 'evening'].includes(String(a.bucket)) ? a.bucket : 'afternoon') as TimeBucket;
      const priority = (['critical', 'high', 'medium', 'low'].includes(String(a.priority)) ? a.priority : 'medium') as Priority;
      if (match) {
        match.time_bucket = bucket;
        match.priority = priority;
        if (a.scheduled_start) match.scheduled_start = a.scheduled_start;
        if (Number(a.estimated_minutes) > 0) match.estimated_minutes = Number(a.estimated_minutes);
        match.position = i;
        match.updated_at = now;
        updated++;
      } else {
        nextTasks.push({
          id: `ai-${Date.now()}-${i}`,
          user_id: 'default',
          title: a.title.trim(),
          description: '',
          date: TODAY,
          time_bucket: bucket,
          scheduled_start: a.scheduled_start || null,
          estimated_minutes: Number(a.estimated_minutes) > 0 ? Number(a.estimated_minutes) : 30,
          priority,
          priority_reason: 'Approved from AI suggestion',
          status: 'todo',
          position: nextTasks.length + i,
          goal_id: null,
          recurrence: 'none',
          is_break: false,
          original_date: TODAY,
          rollover_count: 0,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        });
        added++;
      }
    });

    setTasks(nextTasks);
    triggerSync(nextTasks);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              proposalStatus: 'applied',
              receipt: { label: `Applied (${updated} updated, ${added} added)`, before },
            }
          : m
      )
    );
    showToast(`Applied: ${updated} updated, ${added} added`);
  };

  const dismissProposal = (msgId: string) => {
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, proposalStatus: 'dismissed' } : m)));
  };

  const undoChat = (msgId: string) => {
    const target = messages.find((m) => m.id === msgId);
    if (!target?.receipt || target.receipt.undone) return;
    setTasks(target.receipt.before);
    setMessages((prev) => prev.map((m) => (m.id === msgId && m.receipt ? { ...m, receipt: { ...m.receipt, undone: true } } : m)));
    triggerSync(target.receipt.before);
    showToast('Reverted action');
  };

  const priorityColor = (p: Priority) =>
    p === 'critical' ? theme.red : p === 'high' ? theme.amber : p === 'medium' ? theme.accent : theme.muted;

  const syncLabel =
    !syncSettings.cloudBackupEnabled || syncStatus === 'local'
      ? 'Local Only'
      : syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'synced'
      ? 'Synced'
      : 'Offline';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: wallpaper.id !== 'none' ? wallpaper.tint : theme.bg, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 28) : 0 }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar barStyle={theme.mode === 'light' ? 'dark-content' : 'light-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>
            {tab === 'today' ? 'Today' : tab === 'goals' ? 'Goals' : tab === 'review' ? 'Morning Review' : tab === 'chat' ? 'AI Chat' : 'Settings'}
          </Text>
          <Text style={[styles.sub, { color: theme.muted }]}>DayFlow AI • Local-first</Text>
        </View>
        <TouchableOpacity
          onPress={() => (syncSettings.cloudBackupEnabled ? triggerSync() : setTab('settings'))}
          style={[styles.badge, { borderColor: syncStatus === 'synced' ? theme.green : theme.border, backgroundColor: theme.surface2 }]}
        >
          <Text style={{ fontSize: 11, fontWeight: '700', color: syncStatus === 'synced' ? theme.green : theme.muted }}>
            ● {syncLabel}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 24 }}>
        {tab === 'today' && (
          <>
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accent, marginBottom: 4 }}>TODAY'S CONTEXT / SITUATION</Text>
              <TextInput
                value={contextNote}
                onChangeText={setContextNote}
                placeholder="Add today's situation, energy, or constraints..."
                placeholderTextColor={theme.muted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2 }]}
              />
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.row}>
                <Text style={{ color: theme.muted, fontSize: 12 }}>Planned capacity</Text>
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                  {totalHrs.toFixed(1)}h / {availableHours}h (avg {realisticAvgHrs}h)
                </Text>
              </View>
              <View style={[styles.progressBg, { backgroundColor: theme.surface2 }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, (totalHrs / availableHours) * 100)}%`,
                      backgroundColor: totalHrs > availableHours ? theme.red : totalHrs > realisticAvgHrs ? theme.amber : theme.green,
                    },
                  ]}
                />
              </View>
              <Text style={{ marginTop: 6, fontSize: 11.5, color: totalHrs > availableHours ? theme.red : totalHrs > realisticAvgHrs ? theme.amber : theme.green }}>
                {totalHrs > availableHours
                  ? `⚠️ Overloaded vs ${availableHours}h day & avg ${realisticAvgHrs}h completed.`
                  : totalHrs > realisticAvgHrs
                  ? `💡 Above typical pace (${realisticAvgHrs}h/day completed).`
                  : `✅ Realistic plan within your typical ${realisticAvgHrs}h/day pace.`}
              </Text>
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.row, { marginBottom: 4 }]}>
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>🎯 Top 3 Daily Focus</Text>
                <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '700' }}>Consistency: 4/5 days</Text>
              </View>
              {top3.map((t, i) => (
                <Text key={t.id} style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>
                  {i + 1}. {t.title} ({t.priority})
                </Text>
              ))}
            </View>

            <View style={styles.row}>
              <TextInput
                placeholder="Add a task for today..."
                placeholderTextColor={theme.muted}
                value={newTitle}
                onChangeText={setNewTitle}
                onSubmitEditing={addTask}
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
              />
              <TouchableOpacity onPress={addTask} style={[styles.btn, { backgroundColor: theme.accent, marginLeft: 8 }]}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Add</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.row, { marginTop: 8, gap: 6 }]}>
              <TextInput
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.muted}
                value={selectedDate}
                onChangeText={setSelectedDate}
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border, backgroundColor: theme.surface, fontSize: 12 }]}
              />
              <TextInput
                placeholder="HH:mm (opt)"
                placeholderTextColor={theme.muted}
                value={selectedTime}
                onChangeText={setSelectedTime}
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border, backgroundColor: theme.surface, fontSize: 12 }]}
              />
            </View>

            <View style={[styles.row, { marginTop: 8, marginBottom: 10, flexWrap: 'wrap', gap: 6 }]}>
              <TouchableOpacity onPress={addBreak} style={[styles.btnSm, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '600' }}>☕ + Break (15m)</Text>
              </TouchableOpacity>
              {(['none', 'daily', 'weekdays', 'weekly'] as Recurrence[]).map((r) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => setRecurrence(r)}
                  style={[styles.btnSm, { backgroundColor: recurrence === r ? theme.accent : theme.surface, borderColor: theme.border, borderWidth: 1 }]}
                >
                  <Text style={{ color: recurrence === r ? '#fff' : theme.muted, fontSize: 11, fontWeight: '600' }}>
                    {r === 'none' ? '1x' : `🔁 ${r}`}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity onPress={() => setAutoPrioritize((v) => !v)}>
                <Text style={{ color: autoPrioritize ? theme.accent : theme.muted, fontSize: 11.5, fontWeight: '600' }}>
                  {autoPrioritize ? '✨ AI On' : 'AI Off'}
                </Text>
              </TouchableOpacity>
            </View>

            {(['morning', 'afternoon', 'evening'] as TimeBucket[]).map((bucket) => {
              const list = todayTasks.filter((t) => t.time_bucket === bucket);
              if (!list.length) return null;
              return (
                <View key={bucket} style={{ marginTop: 6 }}>
                  <Text style={[styles.bucketLabel, { color: theme.muted }]}>
                    {bucket === 'morning' ? '☀️ MORNING' : bucket === 'afternoon' ? '🌤 AFTERNOON' : '🌙 EVENING'} ({list.length})
                  </Text>
                  {list.map((t) => (
                    <View key={t.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, opacity: t.status === 'done' ? 0.6 : 1 }]}>
                      <View style={styles.row}>
                        <TouchableOpacity onPress={() => toggleTask(t.id)} style={{ flex: 1 }}>
                          <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600', textDecorationLine: t.status === 'done' ? 'line-through' : 'none' }}>
                            {t.status === 'done' ? '✅ ' : '⬜ '}
                            {t.title}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => softDeleteTask(t.id)}>
                          <Text style={{ fontSize: 15 }}>🗑</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' }}>
                        <Text style={[styles.pill, { color: priorityColor(t.priority), borderColor: priorityColor(t.priority) }]}>{t.priority}</Text>
                        <Text style={[styles.pill, { color: theme.muted, borderColor: theme.border }]}>{t.estimated_minutes}m</Text>
                        {!!t.scheduled_start && <Text style={[styles.pill, { color: theme.accent, borderColor: theme.accent }]}>⏰ {t.scheduled_start}</Text>}
                        {t.date !== TODAY && <Text style={[styles.pill, { color: theme.muted, borderColor: theme.border }]}>📅 {t.date}</Text>}
                        {t.rollover_count > 0 && <Text style={[styles.pill, { color: theme.red, borderColor: theme.red }]}>Slipped {t.rollover_count}d</Text>}
                        {t.rollover_count >= 2 && (
                          <TouchableOpacity onPress={() => splitTask(t.id)}>
                            <Text style={[styles.pill, { color: theme.accent, borderColor: theme.accent }]}>✂️ Split</Text>
                          </TouchableOpacity>
                        )}
                        {t.recurrence !== 'none' && <Text style={[styles.pill, { color: theme.muted, borderColor: theme.border }]}>🔁 {t.recurrence}</Text>}
                      </View>
                      {!!t.priority_reason && <Text style={{ color: theme.muted, fontSize: 11, marginTop: 4 }}>{t.priority_reason}</Text>}
                    </View>
                  ))}
                </View>
              );
            })}

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, marginTop: 8 }]}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', marginBottom: 4 }}>🌙 Evening Wind-Down Summary</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {doneCount > 0
                  ? `Great progress — ${doneCount} win(s) today! Review remaining ${openCount} open loop(s) before resting.`
                  : `${doneCount} done • ${openCount} open today.${upcomingCount > 0 ? ` (${upcomingCount} upcoming task(s) scheduled for future dates.)` : ''}`}
              </Text>
            </View>
          </>
        )}

        {tab === 'goals' && (
          <>
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Tell AI Your Goal</Text>
              <TextInput
                placeholder="e.g. Ship MVP authentication flow"
                placeholderTextColor={theme.muted}
                value={goalInput}
                onChangeText={setGoalInput}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2, marginBottom: 8 }]}
              />
              <TextInput
                placeholder="Current situation / constraints..."
                placeholderTextColor={theme.muted}
                value={goalSituation}
                onChangeText={setGoalSituation}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2, marginBottom: 8 }]}
              />
              <TouchableOpacity
                onPress={async () => {
                  const title = goalInput.trim();
                  if (!title) return showToast('Enter a goal first');
                  showToast('Asking AI for tasks...');
                  const prompt = `Break this goal into 3-5 concrete, prioritized tasks for today based on the user's situation.
Goal: "${title}"
Situation / constraints: "${goalSituation || 'none'}"
Return ONLY a fenced JSON block in this exact format:
\`\`\`json
[{"title":"Short actionable task","priority":"high","estimatedMinutes":30,"bucket":"morning"}]
\`\`\`
Valid priorities: critical, high, medium, low. Valid buckets: morning, afternoon, evening.`;
                  const currentAttachments = [...attachments];
                  setAttachments([]);
                  const aiRes = await callDirectAi(aiConfig, prompt, selectedModel, thinkingEffort, currentAttachments);
                  let parsedTasks: Array<{ title: string; priority: Priority; estimatedMinutes: number; bucket: TimeBucket }> | null = null;
                  if (aiRes.text) {
                    const match = aiRes.text.match(/```json\s*([\s\S]*?)```/i) || [null, aiRes.text];
                    try {
                      const arr = JSON.parse(match[1] || '[]');
                      if (Array.isArray(arr) && arr.length > 0) {
                        parsedTasks = arr
                          .filter((x) => x?.title)
                          .map((x) => ({
                            title: String(x.title).trim(),
                            priority: (['critical', 'high', 'medium', 'low'].includes(String(x.priority)) ? x.priority : 'medium') as Priority,
                            estimatedMinutes: Number(x.estimatedMinutes) > 0 ? Number(x.estimatedMinutes) : 30,
                            bucket: (['morning', 'afternoon', 'evening'].includes(String(x.bucket)) ? x.bucket : 'afternoon') as TimeBucket,
                          }));
                      }
                    } catch {
                      parsedTasks = null;
                    }
                  }
                  const finalTasks = parsedTasks && parsedTasks.length > 0 ? parsedTasks : localGoalBreakdown(title, goalSituation);
                  setSuggestedTasks(finalTasks.map((r) => ({ ...r, checked: true })));
                  showToast(parsedTasks ? `AI suggested ${finalTasks.length} tasks` : 'Used offline goal breakdown');
                }}
                style={[styles.btn, { backgroundColor: theme.accent, alignItems: 'center' }]}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>✨ Suggest Tasks with AI</Text>
              </TouchableOpacity>
            </View>

            {suggestedTasks.length > 0 && (
              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Suggested Tasks</Text>
                {suggestedTasks.map((s, idx) => (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => setSuggestedTasks((prev) => prev.map((x, i) => (i === idx ? { ...x, checked: !x.checked } : x)))}
                    style={[styles.row, { marginVertical: 5 }]}
                  >
                    <Text style={{ color: theme.text, fontSize: 13, flex: 1 }}>
                      {s.checked ? '☑️ ' : '⬜ '}
                      {s.title}
                    </Text>
                    <Text style={{ color: priorityColor(s.priority), fontSize: 11, fontWeight: '700' }}>{s.priority}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  onPress={() => {
                    const chosen = suggestedTasks.filter((s) => s.checked);
                    const now = new Date().toISOString();
                    const gid = `g-${Date.now()}`;
                    const gTitle = goalInput.trim() || 'New Goal';
                    const newGoals = [...goals, { id: gid, user_id: 'default', title: gTitle, description: '', situation: goalSituation, status: 'active' as const, created_at: now, updated_at: now, deleted_at: null }];
                    const newTasks = [
                      ...tasks,
                      ...chosen.map((s, i) => ({
                        id: `gt-${Date.now()}-${i}`,
                        user_id: 'default',
                        title: s.title,
                        description: '',
                        date: TODAY,
                        time_bucket: s.bucket,
                        scheduled_start: null,
                        estimated_minutes: s.estimatedMinutes,
                        priority: s.priority,
                        priority_reason: 'Generated from goal',
                        status: 'todo' as const,
                        position: tasks.length + i,
                        goal_id: gid,
                        goal_title: gTitle,
                        recurrence: 'none' as const,
                        is_break: false,
                        original_date: TODAY,
                        rollover_count: 0,
                        created_at: now,
                        updated_at: now,
                        deleted_at: null,
                      })),
                    ];
                    setGoals(newGoals);
                    setTasks(newTasks);
                    setSuggestedTasks([]);
                    triggerSync(newTasks, newGoals);
                    showToast(`Added ${chosen.length} tasks to Today`);
                  }}
                  style={[styles.btn, { backgroundColor: theme.green, marginTop: 8, alignItems: 'center' }]}
                >
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Add Selected to Today</Text>
                </TouchableOpacity>
              </View>
            )}

            <Text style={[styles.bucketLabel, { color: theme.muted }]}>ACTIVE GOALS</Text>
            {goals.filter((g) => !g.deleted_at).map((g) => (
              <View key={g.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{g.title}</Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5, marginTop: 2 }}>
                      {tasks.filter((t) => !t.deleted_at && t.goal_id === g.id && t.status === 'done').length} / {tasks.filter((t) => !t.deleted_at && t.goal_id === g.id).length} tasks done
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => softDeleteGoal(g.id)}>
                    <Text style={{ fontSize: 16 }}>🗑</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}

        {tab === 'review' && (
          <>
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Previous Days Planned vs Completed</Text>
              <Text style={{ color: theme.green, fontSize: 13, fontWeight: '600' }}>✅ {previousCompletedCount} Completed</Text>
              <Text style={{ color: previousUncompleted.length > 0 ? theme.amber : theme.muted, fontSize: 13, fontWeight: '600', marginTop: 4 }}>
                🔄 {previousUncompleted.length} Uncompleted / Rolled Over
              </Text>
            </View>
            {previousUncompleted.length === 0 ? (
              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={{ color: theme.muted, fontSize: 13 }}>No uncompleted tasks from previous days.</Text>
              </View>
            ) : (
              previousUncompleted.map((t) => {
                const isChecked = selectedReviewIds[t.id] ?? true;
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setSelectedReviewIds((prev) => ({ ...prev, [t.id]: !isChecked }))}
                    style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  >
                    <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '600' }}>
                      {isChecked ? '☑️ ' : '⬜ '}
                      {t.title}
                    </Text>
                    <Text style={{ color: theme.red, fontSize: 11, marginTop: 4 }}>
                      From {t.date} • {t.priority} • {t.estimated_minutes}m
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
            <TouchableOpacity
              onPress={() => {
                const chosen = previousUncompleted.filter((t) => selectedReviewIds[t.id] ?? true);
                if (!chosen.length) return showToast('Select at least one task');
                const now = new Date().toISOString();
                const chosenIds = new Set(chosen.map((c) => c.id));
                const nextList = tasks.map((t) =>
                  chosenIds.has(t.id)
                    ? {
                        ...t,
                        date: TODAY,
                        time_bucket: 'morning' as TimeBucket,
                        rollover_count: t.rollover_count + 1,
                        priority_reason: `Carried over from ${t.date}`,
                        updated_at: now,
                      }
                    : t
                );
                setTasks(nextList);
                setSelectedReviewIds({});
                triggerSync(nextList);
                showToast(`Moved ${chosen.length} task(s) to Today`);
              }}
              style={[styles.btn, { backgroundColor: theme.accent, alignItems: 'center' }]}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>Apply Selected to Today</Text>
            </TouchableOpacity>
          </>
        )}

        {tab === 'chat' && (
          <>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              {['Reorder by priority', 'Mark standup done', 'Move to morning', 'Soft delete invoice'].map((chip) => (
                <TouchableOpacity key={chip} onPress={() => handleSendChat(chip)} style={[styles.btnSm, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                  <Text style={{ color: theme.accent, fontSize: 11 }}>{chip}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {messages.map((m) => (
              <View
                key={m.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: m.role === 'user' ? theme.accent : theme.surface,
                    borderColor: m.role === 'user' ? theme.accent : theme.border,
                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '90%',
                  },
                ]}
              >
                <Text style={{ color: m.role === 'user' ? '#fff' : theme.text, fontSize: 13 }}>{m.content}</Text>
                {m.pendingActions && m.proposalStatus === 'pending' && (
                  <View style={{ marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.border }}>
                    <Text style={{ color: theme.muted, fontSize: 11, marginBottom: 6 }}>
                      Proposed {m.pendingActions.length} change(s) — waiting for your approval:
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TouchableOpacity onPress={() => approveProposal(m.id)} style={[styles.btnSm, { flex: 1, alignItems: 'center', backgroundColor: theme.green }]}>
                        <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '700' }}>✅ Approve & Apply</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => dismissProposal(m.id)} style={[styles.btnSm, { backgroundColor: theme.surface2 }]}>
                        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: '700' }}>Dismiss</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
                {m.receipt && (
                  <View style={[styles.row, { marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.border }]}>
                    <Text style={{ color: theme.muted, fontSize: 11, flex: 1 }}>
                      {m.receipt.undone ? '↩️ Undone' : `✅ ${m.receipt.label}`}
                    </Text>
                    {!m.receipt.undone && (
                      <TouchableOpacity onPress={() => undoChat(m.id)} style={[styles.btnSm, { backgroundColor: theme.surface2 }]}>
                        <Text style={{ color: theme.text, fontSize: 11, fontWeight: '700' }}>Undo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            ))}
            {attachments.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {attachments.map((a, idx) => (
                  <TouchableOpacity
                    key={`${a.name}-${idx}`}
                    onPress={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    style={[styles.btnSm, { backgroundColor: theme.surface2, borderColor: theme.accent, borderWidth: 1 }]}
                  >
                    <Text style={{ color: theme.text, fontSize: 11 }}>📎 {a.name} ×</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
              <TouchableOpacity onPress={() => pickImage(true)} style={[styles.btnSm, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <Text style={{ color: theme.text, fontSize: 12 }}>📷 Camera</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => pickImage(false)} style={[styles.btnSm, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <Text style={{ color: theme.text, fontSize: 12 }}>🖼 Image</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={pickFile} style={[styles.btnSm, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <Text style={{ color: theme.text, fontSize: 12 }}>📎 File</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.row, { marginTop: 8 }]}>
              <TextInput
                placeholder="Schedule, reorder, mark status..."
                placeholderTextColor={theme.muted}
                value={chatInput}
                onChangeText={setChatInput}
                onSubmitEditing={() => handleSendChat()}
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
              />
              <TouchableOpacity onPress={() => handleSendChat()} style={[styles.btn, { backgroundColor: theme.accent, marginLeft: 8 }]}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Send</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {tab === 'settings' && (
          <>
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.row}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 2 }]}>Cloud Backup (Rust Backend)</Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5 }}>Off = 100% local. AI keys never leave this device.</Text>
                </View>
                <Switch
                  value={syncSettings.cloudBackupEnabled}
                  onValueChange={(v) => {
                    setSyncSettings((s) => ({ ...s, cloudBackupEnabled: v }));
                    setSyncStatus(v ? 'synced' : 'local');
                    showToast(v ? 'Cloud Backup ON' : 'Local Only');
                  }}
                />
              </View>
              {syncSettings.cloudBackupEnabled && (
                <>
                  <TextInput
                    value={syncSettings.serverUrl}
                    onChangeText={(serverUrl) => setSyncSettings((s) => ({ ...s, serverUrl }))}
                    placeholder="Rust Sync URL"
                    placeholderTextColor={theme.muted}
                    style={[styles.input, { marginTop: 10, color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2 }]}
                  />
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                    <TouchableOpacity onPress={() => triggerSync()} style={[styles.btnSm, { flex: 1, alignItems: 'center', backgroundColor: theme.green }]}>
                      <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '700' }}>⬆️ Push Now</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => triggerPull(true)} style={[styles.btnSm, { flex: 1, alignItems: 'center', backgroundColor: theme.accent }]}>
                      <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '700' }}>⬇️ Pull Tasks</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>AI Subscription Bridge & Models</Text>
              <TextInput
                value={bridgeUrl}
                onChangeText={setBridgeUrl}
                placeholder="Bridge URL (e.g. http://10.0.2.2:8787)"
                placeholderTextColor={theme.muted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2, marginBottom: 6 }]}
              />
              <TextInput
                value={bridgeToken}
                onChangeText={setBridgeToken}
                placeholder="Bridge Bearer Token (optional)"
                placeholderTextColor={theme.muted}
                secureTextEntry
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2, marginBottom: 8 }]}
              />
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                {(['google', 'openai', 'anthropic'] as AiProvider[]).map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => {
                      setAiConfig((c) => ({ ...c, activeProvider: p }));
                      const list = availableModels[p] || [];
                      if (list.length) setSelectedModel(list[0]);
                      showToast(`Active AI: ${p}`);
                    }}
                    style={[styles.btnSm, { flex: 1, alignItems: 'center', backgroundColor: aiConfig.activeProvider === p ? theme.green : theme.surface2 }]}
                  >
                    <Text style={{ color: aiConfig.activeProvider === p ? '#fff' : theme.text, fontSize: 11.5, fontWeight: '700' }}>
                      {p === 'google' ? 'Gemini' : p === 'openai' ? 'OpenAI' : 'Claude'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                value={aiConfig.googleKey}
                onChangeText={(googleKey) => setAiConfig((c) => ({ ...c, googleKey }))}
                placeholder="Paste API Key (Google / OpenAI / Anthropic)"
                placeholderTextColor={theme.muted}
                secureTextEntry
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface2, marginBottom: 6 }]}
              />
              <TouchableOpacity onPress={fetchModelsFromKey} style={[styles.btnSm, { backgroundColor: theme.accent, alignItems: 'center', marginBottom: 8 }]}>
                <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '700' }}>🔑 Fetch Available Models from Key</Text>
              </TouchableOpacity>
              <Text style={{ color: theme.muted, fontSize: 11, marginBottom: 6 }}>Thinking Effort ({thinkingEffort})</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                {(['off', 'low', 'medium', 'high'] as const).map((eff) => (
                  <TouchableOpacity
                    key={eff}
                    onPress={() => {
                      setThinkingEffort(eff);
                      showToast(`Thinking effort: ${eff}`);
                    }}
                    style={[styles.btnSm, { flex: 1, alignItems: 'center', backgroundColor: thinkingEffort === eff ? theme.accent : theme.surface2 }]}
                  >
                    <Text style={{ color: thinkingEffort === eff ? '#fff' : theme.text, fontSize: 11, fontWeight: '600' }}>{eff}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={{ color: theme.muted, fontSize: 11, marginBottom: 6 }}>Select Model ({selectedModel})</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {(availableModels[aiConfig.activeProvider] || []).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => {
                      setSelectedModel(m);
                      showToast(`Model: ${m}`);
                    }}
                    style={[styles.btnSm, { backgroundColor: selectedModel === m ? theme.accent : theme.surface2 }]}
                  >
                    <Text style={{ color: selectedModel === m ? '#fff' : theme.text, fontSize: 11 }}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity onPress={fetchBridgeModels} style={[styles.btnSm, { backgroundColor: theme.surface2, alignItems: 'center', borderWidth: 1, borderColor: theme.border }]}>
                <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '700' }}>🔄 Refresh Models from Bridge</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>App Wallpaper</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {WALLPAPERS.map((w) => (
                  <TouchableOpacity
                    key={w.id}
                    onPress={() => {
                      setWallpaperId(w.id);
                      showToast(`Wallpaper: ${w.name}`);
                    }}
                    style={[styles.btnSm, { backgroundColor: wallpaperId === w.id ? theme.accent : theme.surface2 }]}
                  >
                    <Text style={{ color: wallpaperId === w.id ? '#fff' : theme.text, fontSize: 11.5 }}>{w.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Color Theme (20 Psychology Palettes)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {THEMES.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setThemeId(t.id)}
                    style={[
                      styles.btnSm,
                      {
                        width: '48%',
                        backgroundColor: t.surface,
                        borderWidth: themeId === t.id ? 2 : 1,
                        borderColor: themeId === t.id ? t.accent : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: t.text, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                      {t.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.row}>
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>🗑 Trash ({trashCount} soft-deleted)</Text>
                <TouchableOpacity onPress={restoreAllTrash} style={[styles.btnSm, { backgroundColor: theme.surface2 }]}>
                  <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '700' }}>Restore All</Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {toast && (
        <View style={[styles.toast, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
          <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>{toast}</Text>
        </View>
      )}

      {/* Bottom Tab Bar */}
      <View style={[styles.nav, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        {([
          ['today', '📅', 'Today'],
          ['goals', '🎯', 'Goals'],
          ['review', '🔄', 'Review'],
          ['chat', '💬', 'Chat'],
          ['settings', '⚙️', 'Settings'],
        ] as Array<[Tab, string, string]>).map(([id, ico, label]) => (
          <TouchableOpacity key={id} onPress={() => setTab(id)} style={[styles.navBtn, tab === id && { backgroundColor: theme.surface2 }]}>
            <Text style={{ fontSize: 17 }}>{ico}</Text>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: tab === id ? theme.accent : theme.muted }}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  title: { fontSize: 20, fontWeight: '800' },
  sub: { fontSize: 11.5, marginTop: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 12 },
  card: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  btnSm: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8 },
  pill: { fontSize: 10.5, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  bucketLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  progressBg: { height: 7, borderRadius: 999, overflow: 'hidden', marginTop: 6 },
  progressFill: { height: '100%', borderRadius: 999 },
  nav: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8, paddingBottom: Platform.OS === 'android' ? 44 : 8, paddingHorizontal: 6 },
  navBtn: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10 },
  toast: { position: 'absolute', bottom: 120, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
});
