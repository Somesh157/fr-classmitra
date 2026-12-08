import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RESOURCE_CATEGORIES, ResourceCategoryId, SharedResource } from '../resources';
import { getApiUrl } from '../api';

const API_URL = getApiUrl();
const TOKEN_KEY = 'steach.admin.token';

type ClassRow = { _id: string; grade: string; section: string; subject: string };
type PendingResource = { uri: string; name: string; size?: number; mimeType?: string };
type AdminPage = 'overview' | 'resources';
type AnalyticsRow = {
  downloads: number;
  totalLogins: number;
  teacherLogins: number;
  studentLogins: number;
  recentInstalls: {
    installationId: string;
    loginCount: number;
    teacherLoginCount: number;
    studentLoginCount: number;
    lastLoginAt?: string;
    lastSeenAt?: string;
  }[];
};

export default function AdminScreen() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classGrade, setClassGrade] = useState('');
  const [classSection, setClassSection] = useState('');
  const [classSubject, setClassSubject] = useState('');
  const [analytics, setAnalytics] = useState<AnalyticsRow | null>(null);
  const [activePage, setActivePage] = useState<AdminPage>('overview');
  const [resources, setResources] = useState<SharedResource[]>([]);
  const [resourceCategory, setResourceCategory] = useState<ResourceCategoryId | null>(null);
  const [resourceTitle, setResourceTitle] = useState('');
  const [pendingResource, setPendingResource] = useState<PendingResource | null>(null);
  const [uploadingResource, setUploadingResource] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(TOKEN_KEY).then((saved) => setToken(saved));
  }, []);

  useEffect(() => {
    if (!token) return;
    void (async () => {
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [classResponse, resourceResponse] = await Promise.all([
          fetch(`${API_URL}/admin/classes`, { headers }),
          fetch(`${API_URL}/admin/resources`, { headers }),
        ]);
        const analyticsResponse = await fetch(`${API_URL}/admin/analytics`, { headers });
        if (!classResponse.ok || !resourceResponse.ok || !analyticsResponse.ok) throw new Error('Server unavailable');
        const [classRows, resourceRows, analyticsRows] = await Promise.all([
          classResponse.json(),
          resourceResponse.json(),
          analyticsResponse.json(),
        ]);
        setClasses(classRows);
        setResources(resourceRows);
        setAnalytics(analyticsRows);
      } catch (error) {
        Alert.alert('Could not load admin data', error instanceof Error ? error.message : 'Server unavailable');
      }
    })();
  }, [token]);

  async function api(path: string, authToken: string, options: RequestInit = {}) {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        ...options.headers,
      },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(body.error || 'Request failed');
    }
    return response.status === 204 ? null : response.json();
  }

  async function loadData(authToken: string) {
    try {
      const [classRows, resourceRows, analyticsRows] = await Promise.all([
        api('/admin/classes', authToken),
        api('/admin/resources', authToken),
        api('/admin/analytics', authToken),
      ]);
      setClasses(classRows);
      setResources(resourceRows);
      setAnalytics(analyticsRows);
    } catch (error) {
      Alert.alert('Could not load admin data', error instanceof Error ? error.message : 'Server unavailable');
    }
  }

  async function login() {
    if (!email.trim() || !password) {
      setLoginError('Enter your admin email and password.');
      return;
    }

    setLoginError('');
    setLoggingIn(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = await response.json().catch(() => ({ error: 'Invalid server response' }));
      if (!response.ok) throw new Error(body.error || 'Login failed');
      if (body.user?.role !== 'admin') throw new Error('This account does not have admin access.');
      if (typeof body.token !== 'string') throw new Error('The server returned an invalid sign-in response.');
      await AsyncStorage.setItem(TOKEN_KEY, body.token);
      setToken(body.token);
      setPassword('');
      setShowPassword(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Try again.';
      setLoginError(/failed to fetch|network request failed|networkerror|connection refused/i.test(message)
        ? 'Cannot reach the admin server. Start MongoDB and run npm run server.'
        : message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function addClass() {
    if (!token) return;
    if (!classGrade.trim() || !classSection.trim() || !classSubject.trim()) {
      Alert.alert('Complete class details');
      return;
    }
    await api('/admin/classes', token, {
      method: 'POST',
      body: JSON.stringify({ grade: classGrade, section: classSection, subject: classSubject }),
    });
    setClassGrade('');
    setClassSection('');
    setClassSubject('');
    await loadData(token);
  }

  async function deleteClass(id: string) {
    if (!token) return;
    await api(`/admin/classes/${id}`, token, { method: 'DELETE' });
    await loadData(token);
  }

  async function pickResourceFile() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      const mimeType = asset.mimeType?.split(';')[0].trim().toLowerCase();
      const isPdf = mimeType === 'application/pdf' || (!mimeType && /\.pdf$/i.test(asset.name));
      if (!isPdf) {
        Alert.alert('PDF files only', 'Choose a PDF document for the shared library.');
        return;
      }
      if (asset.size !== undefined && asset.size > 10 * 1024 * 1024) {
        Alert.alert('File is too large', 'PDF files must be 10 MB or smaller.');
        return;
      }

      setPendingResource({
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        mimeType: 'application/pdf',
      });
      setResourceTitle((current) => current || asset.name.replace(/\.pdf$/i, ''));
    } catch (error) {
      Alert.alert('Could not choose file', error instanceof Error ? error.message : 'Try selecting the file again.');
    }
  }

  async function uploadResource() {
    if (!token || !resourceCategory || !pendingResource || uploadingResource) return;
    const name = resourceTitle.trim();
    if (!name) {
      Alert.alert('Add a title', 'Enter a name for this resource before uploading.');
      return;
    }
    if (name.length > 100) {
      Alert.alert('Title is too long', 'Keep the resource title under 100 characters.');
      return;
    }

    setUploadingResource(true);
    try {
      let fileData: string;
      if (Platform.OS === 'web') {
        const response = await fetch(pendingResource.uri);
        if (!response.ok) throw new Error('Could not read the selected PDF.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        const chunks: string[] = [];
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
        }
        fileData = btoa(chunks.join(''));
      } else {
        fileData = await FileSystem.readAsStringAsync(pendingResource.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
      }

      await api('/admin/resources', token, {
        method: 'POST',
        body: JSON.stringify({ category: resourceCategory, name, fileData }),
      });
      const resourceRows = await api('/admin/resources', token);
      setResources(resourceRows);
      setPendingResource(null);
      setResourceTitle('');
      Alert.alert('Resource published', 'It is now available in teacher and student resource libraries.');
    } catch (error) {
      Alert.alert('Could not publish resource', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setUploadingResource(false);
    }
  }

  function deleteResource(id: string, name: string) {
    if (!token) return;
    Alert.alert('Remove shared resource?', `“${name}” will no longer be available to teachers and students.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void api(`/admin/resources/${id}`, token, { method: 'DELETE' })
            .then(() => api('/admin/resources', token))
            .then((rows) => setResources(rows))
            .catch((error: unknown) => {
              Alert.alert('Could not remove resource', error instanceof Error ? error.message : 'Try again.');
            });
        },
      },
    ]);
  }

  async function signOut() {
    await AsyncStorage.removeItem(TOKEN_KEY);
    router.replace('/');
  }

  const selectedResourceCategory = RESOURCE_CATEGORIES.find((category) => category.id === resourceCategory);
  const categoryResources = resourceCategory
    ? resources.filter((resource) => resource.category === resourceCategory)
    : [];

  if (!token) {
    return (
      <SafeAreaView style={styles.login}>
        <Stack.Screen options={{ title: 'Admin login', headerShown: false }} />
        <View style={styles.loginCard}>
          <Text style={styles.brand}>Class Mitra Admin</Text>
          <Text style={styles.subtitle}>Manage classes and shared learning resources</Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="Admin email" autoCapitalize="none" style={styles.input} />
          <View style={styles.passwordField}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              style={[styles.input, styles.passwordInput]}
            />
            <Pressable
              onPress={() => setShowPassword((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              style={styles.passwordToggle}
            >
              <Text style={styles.passwordToggleIcon}>{showPassword ? '🙈' : '👁'}</Text>
            </Pressable>
          </View>
          {loginError ? <Text accessibilityRole="alert" style={styles.loginError}>{loginError}</Text> : null}
          <Pressable onPress={() => void login()} disabled={loggingIn} style={[styles.primary, loggingIn && styles.primaryDisabled]}>
            <Text style={styles.primaryText}>{loggingIn ? 'Signing in…' : 'Sign in'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <Stack.Screen options={{ title: 'Admin', headerShown: false }} />
      <View style={styles.header}>
        <Text style={styles.brand}>Class Mitra Admin</Text>
        <Pressable onPress={signOut}><Text style={styles.signOut}>Sign out</Text></Pressable>
      </View>
      <View style={styles.pageTabs}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: activePage === 'overview' }}
          onPress={() => setActivePage('overview')}
          style={[styles.pageTab, activePage === 'overview' && styles.pageTabActive]}
        >
          <Text style={[styles.pageTabIcon, activePage === 'overview' && styles.pageTabTextActive]}>▦</Text>
          <Text style={[styles.pageTabText, activePage === 'overview' && styles.pageTabTextActive]}>Overview</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: activePage === 'resources' }}
          onPress={() => setActivePage('resources')}
          style={[styles.pageTab, activePage === 'resources' && styles.pageTabActive]}
        >
          <Text style={[styles.pageTabIcon, activePage === 'resources' && styles.pageTabTextActive]}>▤</Text>
          <Text style={[styles.pageTabText, activePage === 'resources' && styles.pageTabTextActive]}>Learning resources</Text>
          {resources.length > 0 ? (
            <View style={[styles.pageTabBadge, activePage === 'resources' && styles.pageTabBadgeActive]}>
              <Text style={[styles.pageTabBadgeText, activePage === 'resources' && styles.pageTabTextActive]}>{resources.length}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {activePage === 'overview' ? (
          <>
            <Text style={styles.section}>App overview</Text>
            <View style={styles.metricGrid}>
              <View style={styles.metricCard}><Text style={styles.metricValue}>{analytics?.downloads ?? 0}</Text><Text style={styles.metricLabel}>App downloads / installs</Text></View>
              <View style={styles.metricCard}><Text style={styles.metricValue}>{analytics?.totalLogins ?? 0}</Text><Text style={styles.metricLabel}>Total logins</Text></View>
              <View style={styles.metricCard}><Text style={styles.metricValue}>{analytics?.teacherLogins ?? 0}</Text><Text style={styles.metricLabel}>Teacher logins</Text></View>
              <View style={styles.metricCard}><Text style={styles.metricValue}>{analytics?.studentLogins ?? 0}</Text><Text style={styles.metricLabel}>Student logins</Text></View>
            </View>
          </>
        ) : null}
        {activePage === 'resources' && <View style={styles.resourcePanel}>
          <View style={styles.resourceHero}>
            <View style={styles.resourceHeroCopy}>
              <Text style={styles.resourceEyebrow}>SHARED LIBRARY</Text>
              <Text style={styles.resourceHeroTitle}>Learning resources</Text>
              <Text style={styles.resourceHeroSubtitle}>Publish PDFs for every teacher and student.</Text>
            </View>
            <View style={styles.resourceHeroIcon}><Text style={styles.resourceHeroEmoji}>▤</Text></View>
          </View>
          <View style={styles.resourceStats}>
            <View style={styles.resourceStatCard}>
              <Text style={styles.resourceStatValue}>{resources.length}</Text>
              <Text style={styles.resourceStatLabel}>Published resources</Text>
            </View>
            <View style={styles.resourceStatCard}>
              <Text style={styles.resourceStatValue}>{new Set(resources.map((item) => item.category)).size}</Text>
              <Text style={styles.resourceStatLabel}>Categories in use</Text>
            </View>
          </View>

          {selectedResourceCategory ? (
            <>
              <View style={styles.resourceDetailHeader}>
                <Pressable
                  onPress={() => {
                    setResourceCategory(null);
                    setPendingResource(null);
                    setResourceTitle('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Back to resource categories"
                  style={styles.resourceBackButton}
                >
                  <Text style={styles.resourceBackIcon}>‹</Text>
                </Pressable>
                <View style={styles.resourceCategoryIconLarge}>
                  <Text style={styles.resourceCategoryIcon}>{selectedResourceCategory.icon}</Text>
                </View>
                <View style={styles.resourceDetailCopy}>
                  <Text style={styles.resourceDetailTitle}>{selectedResourceCategory.label}</Text>
                  <Text style={styles.resourceListCaption}>{categoryResources.length} published files</Text>
                </View>
              </View>

              <Text style={styles.resourceSectionTitle}>Upload to {selectedResourceCategory.label}</Text>
              <Text style={styles.resourceFieldLabel}>Resource title</Text>
              <TextInput
                value={resourceTitle}
                onChangeText={setResourceTitle}
                placeholder="e.g. Chapter 4 — Practice worksheet"
                maxLength={100}
                style={styles.input}
              />
              <Pressable onPress={() => void pickResourceFile()} style={styles.filePicker}>
                <Text style={styles.filePickerIcon}>＋</Text>
                <View style={styles.filePickerCopy}>
                  <Text style={styles.filePickerTitle}>{pendingResource ? 'Choose a different PDF' : 'Select a PDF to upload'}</Text>
                  <Text style={styles.filePickerHint}>PDF only · Up to 10 MB</Text>
                </View>
                <Text style={styles.filePickerAction}>Browse</Text>
              </Pressable>
              {pendingResource ? (
                <View style={styles.pendingResource}>
                  <Text style={styles.pendingResourceIcon}>PDF</Text>
                  <View style={styles.pendingResourceCopy}>
                    <Text style={styles.pendingResourceName} numberOfLines={1}>{pendingResource.name}</Text>
                    <Text style={styles.pendingResourceMeta}>
                      {pendingResource.size === undefined ? 'Ready to upload' : `${(pendingResource.size / 1024 / 1024).toFixed(1)} MB`}
                    </Text>
                  </View>
                  <Pressable onPress={() => setPendingResource(null)} accessibilityRole="button" accessibilityLabel="Remove selected PDF">
                    <Text style={styles.pendingResourceRemove}>×</Text>
                  </Pressable>
                </View>
              ) : null}
              <Pressable
                onPress={() => void uploadResource()}
                disabled={!pendingResource || uploadingResource}
                style={[styles.publishButton, (!pendingResource || uploadingResource) && styles.publishButtonDisabled]}
              >
                <Text style={styles.publishButtonText}>{uploadingResource ? 'Publishing…' : 'Publish to library'}</Text>
              </Pressable>

              <View style={styles.resourceListHeading}>
                <View>
                  <Text style={styles.resourceSectionTitle}>Published files</Text>
                  <Text style={styles.resourceListCaption}>Available in this resource category</Text>
                </View>
                <View style={styles.resourceCountPill}><Text style={styles.resourceCountText}>{categoryResources.length}</Text></View>
              </View>
              {categoryResources.length === 0 ? (
                <View style={styles.resourceEmpty}>
                  <Text style={styles.resourceEmptyIcon}>{selectedResourceCategory.icon}</Text>
                  <Text style={styles.resourceEmptyTitle}>No files in this category yet</Text>
                  <Text style={styles.resourceEmptyText}>Select a PDF above to add the first resource to {selectedResourceCategory.label}.</Text>
                </View>
              ) : categoryResources.map((item) => (
                <View key={item.id} style={styles.resourceRow}>
                  <View style={styles.resourceFileIcon}><Text style={styles.resourceFileIconText}>PDF</Text></View>
                  <View style={styles.resourceRowCopy}>
                    <Text style={styles.resourceRowTitle} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.resourceRowMeta} numberOfLines={1}>{(item.size / 1024).toFixed(0)} KB</Text>
                  </View>
                  <Pressable
                    onPress={() => deleteResource(item.id, item.name)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.name}`}
                    style={styles.resourceRemoveButton}
                  >
                    <Text style={styles.resourceRemoveText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
            </>
          ) : (
            <>
              <View style={styles.resourceCategoryBrowserHeader}>
                <Text style={styles.resourceSectionTitle}>Browse categories</Text>
                <Text style={styles.resourceListCaption}>Open a category to upload or manage its PDFs.</Text>
              </View>
              <View style={styles.resourceCategoryGrid}>
                {RESOURCE_CATEGORIES.map((category) => {
                  const count = resources.filter((resource) => resource.category === category.id).length;
                  return (
                    <Pressable
                      key={category.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${category.label}, ${count} resources`}
                      onPress={() => {
                        setResourceCategory(category.id);
                        setPendingResource(null);
                        setResourceTitle('');
                      }}
                      style={styles.resourceCategoryCard}
                    >
                      <View style={styles.resourceCategoryCardIcon}>
                        <Text style={styles.resourceCategoryIcon}>{category.icon}</Text>
                      </View>
                      <View style={styles.resourceCategoryCardCopy}>
                        <Text style={styles.resourceCategoryCardTitle} numberOfLines={2}>{category.label}</Text>
                        <Text style={styles.resourceCategoryCardCount}>{count} {count === 1 ? 'resource' : 'resources'}</Text>
                      </View>
                      <Text style={styles.resourceCategoryArrow}>›</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>}
        {activePage === 'overview' && (
          <>
            <Text style={styles.section}>Add class</Text>
            <TextInput value={classGrade} onChangeText={setClassGrade} placeholder="Grade" style={styles.input} />
            <TextInput value={classSection} onChangeText={setClassSection} placeholder="Section" style={styles.input} />
            <TextInput value={classSubject} onChangeText={setClassSubject} placeholder="Subject" style={styles.input} />
            <Pressable onPress={addClass} style={styles.primary}><Text style={styles.primaryText}>Add class</Text></Pressable>
            {classes.map((item) => (
              <View key={item._id} style={styles.row}>
                <Text style={styles.rowText}>{item.grade} · {item.section} · {item.subject}</Text>
                <Pressable onPress={() => void deleteClass(item._id)}><Text style={styles.delete}>Delete</Text></Pressable>
              </View>
            ))}

          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  login: { flex: 1, justifyContent: 'center', backgroundColor: '#F5F7FB', padding: 20 },
  loginCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20 },
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  header: { height: 66, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', backgroundColor: '#fff' },
  pageTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#EEF1F5' },
  pageTab: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6, borderRadius: 12, backgroundColor: '#F5F7FB' },
  pageTabActive: { backgroundColor: '#EAF0FF' },
  pageTabIcon: { color: '#7D8A9B', fontSize: 15 },
  pageTabText: { color: '#66758A', fontSize: 11, fontWeight: '700' },
  pageTabTextActive: { color: '#2858D8' },
  pageTabBadge: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, backgroundColor: '#E5EAF2' },
  pageTabBadgeActive: { backgroundColor: '#D5E1FF' },
  pageTabBadgeText: { color: '#66758A', fontSize: 9, fontWeight: '800' },
  content: { padding: 20, paddingBottom: 40 },
  brand: { fontSize: 22, fontWeight: '800', color: '#1C2C42' },
  subtitle: { color: '#7D8A9B', marginTop: 6, marginBottom: 18 },
  signOut: { color: '#356CF6', fontWeight: '700' },
  section: { fontSize: 18, fontWeight: '800', color: '#1C2C42', marginTop: 18, marginBottom: 10 },
  input: { height: 48, borderWidth: 1, borderColor: '#E8EDF4', borderRadius: 12, backgroundColor: '#fff', paddingHorizontal: 12, marginBottom: 10 },
  passwordField: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E8EDF4', borderRadius: 12, backgroundColor: '#fff', marginBottom: 10 },
  passwordInput: { flex: 1, borderWidth: 0, backgroundColor: 'transparent', marginBottom: 0 },
  passwordToggle: { minWidth: 48, height: 46, alignItems: 'center', justifyContent: 'center' },
  passwordToggleIcon: { fontSize: 18 },
  loginError: { color: '#C53C48', fontSize: 12, lineHeight: 17, marginBottom: 10 },
  primary: { height: 48, borderRadius: 12, backgroundColor: '#356CF6', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  primaryDisabled: { opacity: 0.65 },
  primaryText: { color: '#fff', fontWeight: '800' },
  row: { minHeight: 54, borderRadius: 12, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, marginBottom: 8 },
  rowText: { flex: 1, color: '#1C2C42', marginRight: 8 },
  delete: { color: '#D85A60', fontWeight: '700' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { width: '48%', minWidth: 150, backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 8 },
  metricValue: { color: '#356CF6', fontSize: 26, fontWeight: '800' },
  metricLabel: { color: '#66758A', fontSize: 12, marginTop: 4 },
  resourcePanel: { backgroundColor: '#fff', borderRadius: 22, padding: 16, marginTop: 18, borderWidth: 1, borderColor: '#E8EDF4' },
  resourceHero: { backgroundColor: '#1C2C42', borderRadius: 18, padding: 18, minHeight: 128, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resourceHeroCopy: { flex: 1, paddingRight: 12 },
  resourceEyebrow: { color: '#AFC4FF', fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  resourceHeroTitle: { color: '#fff', fontSize: 21, fontWeight: '800', marginTop: 7 },
  resourceHeroSubtitle: { color: '#C4CDDA', fontSize: 12, lineHeight: 18, marginTop: 5 },
  resourceHeroIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#344967' },
  resourceHeroEmoji: { color: '#DDE6FF', fontSize: 26, fontWeight: '700' },
  resourceStats: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 20 },
  resourceStatCard: { flex: 1, backgroundColor: '#F5F7FB', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  resourceStatValue: { color: '#356CF6', fontSize: 22, fontWeight: '800' },
  resourceStatLabel: { color: '#66758A', fontSize: 11, marginTop: 3 },
  resourceSectionTitle: { color: '#1C2C42', fontSize: 17, fontWeight: '800' },
  resourceCategoryBrowserHeader: { marginTop: 4, marginBottom: 14 },
  resourceCategoryCard: { minHeight: 82, width: '48%', flexGrow: 1, flexBasis: '46%', flexDirection: 'row', alignItems: 'center', padding: 11, borderRadius: 15, borderWidth: 1, borderColor: '#E8EDF4', backgroundColor: '#fff' },
  resourceCategoryCardIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5FF', marginRight: 9 },
  resourceCategoryCardCopy: { flex: 1 },
  resourceCategoryCardTitle: { color: '#1C2C42', fontSize: 11, lineHeight: 15, fontWeight: '800' },
  resourceCategoryCardCount: { color: '#7D8A9B', fontSize: 10, marginTop: 4 },
  resourceCategoryArrow: { color: '#9AA6B5', fontSize: 24, marginLeft: 3 },
  resourceDetailHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  resourceBackButton: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5FF', marginRight: 10 },
  resourceBackIcon: { color: '#356CF6', fontSize: 30, lineHeight: 34, marginTop: -4 },
  resourceCategoryIconLarge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5FF' },
  resourceDetailCopy: { flex: 1, marginLeft: 11 },
  resourceDetailTitle: { color: '#1C2C42', fontSize: 16, fontWeight: '800' },
  resourceFieldLabel: { color: '#526176', fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  resourceCategoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resourceCategoryIcon: { fontSize: 17 },
  filePicker: { minHeight: 66, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#B9C9E3', backgroundColor: '#F8FAFD', flexDirection: 'row', alignItems: 'center', padding: 12, marginTop: 2 },
  filePickerIcon: { color: '#356CF6', fontSize: 25, fontWeight: '500', marginRight: 10 },
  filePickerCopy: { flex: 1 },
  filePickerTitle: { color: '#1C2C42', fontSize: 12, fontWeight: '700' },
  filePickerHint: { color: '#7D8A9B', fontSize: 10, marginTop: 3 },
  filePickerAction: { color: '#356CF6', fontSize: 12, fontWeight: '800', paddingLeft: 8 },
  pendingResource: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F5F7FB', borderRadius: 12, padding: 10, marginTop: 10 },
  pendingResourceIcon: { color: '#D85A60', fontSize: 10, fontWeight: '900', padding: 7, backgroundColor: '#FDECEE', borderRadius: 8, overflow: 'hidden' },
  pendingResourceCopy: { flex: 1, marginLeft: 10 },
  pendingResourceName: { color: '#1C2C42', fontSize: 12, fontWeight: '700' },
  pendingResourceMeta: { color: '#7D8A9B', fontSize: 10, marginTop: 3 },
  pendingResourceRemove: { color: '#7D8A9B', fontSize: 24, paddingHorizontal: 5 },
  publishButton: { height: 48, borderRadius: 13, backgroundColor: '#356CF6', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  publishButtonDisabled: { backgroundColor: '#AABBE6' },
  publishButtonText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  resourceListHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 10 },
  resourceListCaption: { color: '#7D8A9B', fontSize: 11, marginTop: 4 },
  resourceCountPill: { minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF3FF' },
  resourceCountText: { color: '#356CF6', fontSize: 12, fontWeight: '800' },
  resourceEmpty: { borderRadius: 16, backgroundColor: '#F8FAFD', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 24 },
  resourceEmptyIcon: { color: '#9DB2DB', fontSize: 30, fontWeight: '700' },
  resourceEmptyTitle: { color: '#1C2C42', fontSize: 14, fontWeight: '800', marginTop: 8 },
  resourceEmptyText: { color: '#7D8A9B', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 5 },
  resourceRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#EEF1F5' },
  resourceFileIcon: { width: 38, height: 42, borderRadius: 10, backgroundColor: '#FDECEE', alignItems: 'center', justifyContent: 'center' },
  resourceFileIconText: { color: '#D85A60', fontSize: 9, fontWeight: '900' },
  resourceRowCopy: { flex: 1, marginHorizontal: 10 },
  resourceRowTitle: { color: '#1C2C42', fontSize: 12, fontWeight: '700' },
  resourceRowMeta: { color: '#7D8A9B', fontSize: 10, marginTop: 4 },
  resourceRemoveButton: { borderRadius: 9, backgroundColor: '#FFF1F1', paddingHorizontal: 9, paddingVertical: 8 },
  resourceRemoveText: { color: '#D85A60', fontSize: 10, fontWeight: '800' },
});
