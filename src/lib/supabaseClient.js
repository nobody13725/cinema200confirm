import { createClient } from "@supabase/supabase-js";
import {
  INITIAL_CITIES,
  INITIAL_CATEGORIES,
  INITIAL_CINEMAS,
  INITIAL_ROOMS,
  INITIAL_FILMS,
  INITIAL_USERS,
  INITIAL_COMBOFOODS,
  INITIAL_PROMOTIONS,
  INITIAL_BANNERS,
  INITIAL_SHOWTIMES,
  INITIAL_COMMENTS,
  INITIAL_ORDERS,
  getTodayStr,
} from "../data/initialDbData.js";

const STORAGE_KEY_DB = "movix_db_v7";
const STORAGE_KEY_CONFIG = "movix_supabase_config_v1";
const STORAGE_KEY_REMOTE_SYNCED = "movix_supabase_synced_v1";
const LEGACY_STORAGE_KEY_AUTH = "movix_current_user_v2";
const USER_PROFILE_COLUMNS = "id,auth_user_id,username,full_name,email,phone,address,avatar,role,status,point,tier";
let authenticatedUser = null;
let legacyCredentialsCleaned = false;

export const authService = {
  getCurrentUser() {
    return authenticatedUser;
  },
  setCurrentUser(user) {
    authenticatedUser = user;
  },
  async restoreCurrentUser() {
    const client = getSupabaseClient();
    if (!client) {
      this.setCurrentUser(null);
      return null;
    }

    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      this.setCurrentUser(null);
      clearCachedAccountData();
      return null;
    }

    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    const profile = await getAuthenticatedProfile(data.user);
    const user = mapAuthenticatedUser(data.user, profile);
    this.setCurrentUser(user);
    await dbService.pullFromRemote({ automatic: true });
    return user;
  },
  async signIn(email, password) {
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data.user || !data.session) throw new Error("Supabase không tạo được phiên đăng nhập.");
    const profile = await getAuthenticatedProfile(data.user);
    const user = mapAuthenticatedUser(data.user, profile);
    this.setCurrentUser(user);
    await dbService.pullFromRemote({ automatic: true });
    return user;
  },
  async signUp({ email, password, fullName, phone }) {
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, phone },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    if (!data.user) throw new Error("Supabase không tạo được tài khoản.");
    if (!data.session) return { user: null, needsEmailConfirmation: true };

    const profile = await getAuthenticatedProfile(data.user);
    const user = mapAuthenticatedUser(data.user, profile);
    this.setCurrentUser(user);
    await dbService.pullFromRemote({ automatic: true });
    return { user, needsEmailConfirmation: false };
  },
  async requestPasswordReset(email) {
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/?auth=recovery`,
    });
    if (error) throw error;
  },
  async updatePassword(password) {
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { data, error } = await client.auth.updateUser({ password });
    if (error) throw error;
    if (data.user) {
      const profile = await getAuthenticatedProfile(data.user);
      this.setCurrentUser(mapAuthenticatedUser(data.user, profile));
    }
  },
  async changePassword(currentPassword, newPassword) {
    const user = this.getCurrentUser();
    if (!user?.email) throw new Error("Phiên đăng nhập không hợp lệ.");
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { error: signInError } = await client.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInError) throw new Error("Mật khẩu hiện tại không chính xác.");
    await this.updatePassword(newPassword);
  },
  async logout() {
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    }
    authenticatedUser = null;
    clearCachedAccountData();
  },
  isAdmin(user) {
    const role = user?.appMetadata?.role;
    return role === "admin" || role === "administrator";
  },
  isEmployee(user) {
    const role = user?.appMetadata?.role;
    return role === "employee" || role === "staff";
  },
  isStaffOrAdmin(user) {
    return Boolean(this.isAdmin(user) || this.isEmployee(user));
  },
};

function requireAdminRole(actionLabel = "thực hiện thao tác quản trị") {
  const cur = authService.getCurrentUser();
  if (!authService.isAdmin(cur)) {
    throw new Error(`Từ chối quyền: Chỉ Quản trị viên (Admin) mới được phép ${actionLabel}.`);
  }
}

function mapAuthenticatedUser(authUser, profile) {
  const appMetadata = authUser.app_metadata || {};
  const role = ["admin", "administrator", "employee", "staff"].includes(appMetadata.role)
    ? appMetadata.role
    : "customer";
  return {
    id: profile.id,
    authUserId: authUser.id,
    email: authUser.email || "",
    username: profile?.username || authUser.email?.split("@")[0] || "",
    fullName: profile?.full_name || authUser.user_metadata?.full_name || "",
    name: profile?.full_name || authUser.user_metadata?.full_name || "",
    phone: profile?.phone || authUser.user_metadata?.phone || "",
    address: profile?.address || "",
    avatar: profile?.avatar || "",
    role,
    status: profile?.status || "active",
    point: Number(profile?.point || 0),
    tier: profile?.tier || "Thành viên",
    appMetadata,
  };
}

async function getAuthenticatedProfile(authUser) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from("users")
    .select(USER_PROFILE_COLUMNS)
    .eq("auth_user_id", authUser.id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;

  const profile = {
    id: authUser.id,
    auth_user_id: authUser.id,
    email: authUser.email,
    full_name: authUser.user_metadata?.full_name || authUser.email?.split("@")[0] || "",
    username: authUser.user_metadata?.username || authUser.email?.split("@")[0] || "",
    phone: authUser.user_metadata?.phone || null,
    role: "customer",
    status: "active",
  };
  const { data: created, error: createError } = await client
    .from("users")
    .upsert(profile, { onConflict: "id" })
    .select(USER_PROFILE_COLUMNS)
    .single();
  if (createError) throw createError;
  return created;
}

export function isWatchedOrderStatus(status) {
  return status === "confirmed" || status === "used";
}

export function isOrderMatchingUser(order, user) {
  if (!order || !user) return false;
  if (order.userId && user.id && order.userId === user.id) return true;
  if (user.email && order.email && order.email.toLowerCase() === user.email.toLowerCase()) return true;
  if (user.phone && order.phone && order.phone === user.phone) return true;
  const userNameNorm = (user.fullName || user.name || "").trim().toLowerCase();
  if (userNameNorm && order.userName && order.userName.trim().toLowerCase() === userNameNorm) return true;
  return false;
}

// 1. Quản lý cấu hình Supabase
export function getSupabaseConfig() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error("Lỗi đọc cấu hình Supabase:", e);
  }

  return {
    url: import.meta.env.VITE_SUPABASE_URL || "",
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || "",
  };
}

export function saveSupabaseConfig(url, anonKey) {
  const config = { url: url.trim(), anonKey: anonKey.trim() };
  const previousConfig = getSupabaseConfig();
  localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
  if (previousConfig.url === config.url && previousConfig.anonKey === config.anonKey) {
    if (!syncChannel && !syncStartupPromise) void initializeSupabaseSync();
    return config;
  }

  const previousClient = cachedClient;
  cachedClient = null;
  if (syncChannel) {
    void previousClient?.removeChannel(syncChannel);
    syncChannel = null;
  }
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = null;
  pendingSyncChanges = {};
  syncStartupPromise = null;
  void initializeSupabaseSync();
  return config;
}

let cachedClient = null;
export function getSupabaseClient() {
  if (cachedClient) return cachedClient;
  const config = getSupabaseConfig();
  if (config.url && config.anonKey) {
    try {
      cachedClient = createClient(config.url, config.anonKey);
      return cachedClient;
    } catch (e) {
      console.warn("Không thể khởi tạo Supabase Client:", e);
    }
  }
  return null;
}

// 2. Local Database Repository (Đồng bộ thời gian thực cho ứng dụng)
function initLocalDb() {
  const existing = localStorage.getItem(STORAGE_KEY_DB);
  if (!legacyCredentialsCleaned) {
    localStorage.removeItem(LEGACY_STORAGE_KEY_AUTH);
    legacyCredentialsCleaned = true;
  }
  if (existing) {
    try {
      const db = JSON.parse(existing);
      let credentialsRemoved = false;
      for (const user of Array.isArray(db.users) ? db.users : []) {
        if (Object.prototype.hasOwnProperty.call(user, "password")) {
          delete user.password;
          credentialsRemoved = true;
        }
        if (Object.prototype.hasOwnProperty.call(user, "token")) {
          delete user.token;
          credentialsRemoved = true;
        }
      }
      if (credentialsRemoved) localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(db));
      if (localStorage.getItem(STORAGE_KEY_REMOTE_SYNCED) === "true") {
        for (const table of SYNC_TABLES) {
          if (!Array.isArray(db[table])) db[table] = [];
        }
        if (!Array.isArray(db.banners)) db.banners = [...INITIAL_BANNERS];
        return db;
      }
      let changed = false;

      // Bảo đảm mảng promotions luôn đầy đủ và có các mã mới nhất
      if (!db.promotions || !Array.isArray(db.promotions) || db.promotions.length === 0) {
        db.promotions = [...INITIAL_PROMOTIONS];
        changed = true;
      } else {
        // Đồng bộ các mã mới nếu thiếu (ví dụ: CHAOMOI, VIP20, MOMO15)
        for (const initP of INITIAL_PROMOTIONS) {
          const foundIndex = db.promotions.findIndex(
            (p) => p.code && p.code.trim().toUpperCase() === initP.code.toUpperCase()
          );
          if (foundIndex === -1) {
            db.promotions.push(initP);
            changed = true;
          } else if (!db.promotions[foundIndex].bannerUrl || !db.promotions[foundIndex].title) {
            db.promotions[foundIndex] = {
              ...initP,
              ...db.promotions[foundIndex],
              bannerUrl: initP.bannerUrl,
              title: initP.title,
              category: initP.category,
            };
            changed = true;
          }
        }
      }

      // Bảo đảm mảng banners quảng cáo luôn sẵn sàng
      if (!db.banners || !Array.isArray(db.banners) || db.banners.length === 0) {
        db.banners = [...INITIAL_BANNERS];
        changed = true;
      }

      // Bảo đảm mảng users luôn có đầy đủ tài khoản mẫu (Admin & Khách hàng)
      if (!db.users || !Array.isArray(db.users) || db.users.length === 0) {
        db.users = [...INITIAL_USERS];
        changed = true;
      } else {
        for (const initU of INITIAL_USERS) {
          const idx = db.users.findIndex(
            (u) => u.id === initU.id || u.email?.toLowerCase() === initU.email?.toLowerCase()
          );
          if (idx === -1) {
            db.users.push(initU);
            changed = true;
          } else {
            if (initU.role === "admin" && db.users[idx].role !== "admin") {
              db.users[idx].role = "admin";
              changed = true;
            }
            // Chuẩn hoá phân quyền: Quản trị viên, Nhân viên và Thành viên
            if (initU.role === "admin" || db.users[idx].role === "admin") {
              db.users[idx].role = "admin";
              db.users[idx].tier = "Quản trị viên";
            } else if (initU.role === "employee" || db.users[idx].role === "employee") {
              db.users[idx].role = "employee";
              db.users[idx].tier = "Nhân viên";
            } else {
              db.users[idx].role = "customer";
              db.users[idx].tier = "Thành viên";
            }
          }
        }
      }

      // Helper gộp dữ liệu mẫu mới theo id mà không ghi đè dữ liệu người dùng đã chỉnh/đặt
      const mergeMissingById = (key, initialArr, enrichExisting) => {
        if (!Array.isArray(db[key]) || db[key].length === 0) {
          db[key] = [...initialArr];
          changed = true;
          return;
        }
        const existingMap = new Map(db[key].map((item, idx) => [item.id, idx]));
        for (const initItem of initialArr) {
          const existingIdx = existingMap.get(initItem.id);
          if (existingIdx === undefined) {
            db[key].push(initItem);
            existingMap.set(initItem.id, db[key].length - 1);
            changed = true;
          } else if (typeof enrichExisting === "function") {
            const updated = enrichExisting(db[key][existingIdx], initItem);
            if (updated) {
              db[key][existingIdx] = updated;
              changed = true;
            }
          }
        }
      };

      mergeMissingById("cities", INITIAL_CITIES);
      mergeMissingById("categories", INITIAL_CATEGORIES);
      mergeMissingById("cinemas", INITIAL_CINEMAS, (cur, initC) => {
        if (!cur.hotline || !Array.isArray(cur.amenities) || !cur.status) {
          return {
            ...initC,
            ...cur,
            hotline: cur.hotline || initC.hotline,
            amenities: Array.isArray(cur.amenities) && cur.amenities.length > 0 ? cur.amenities : initC.amenities,
            status: cur.status || initC.status,
          };
        }
        return null;
      });
      mergeMissingById("rooms", INITIAL_ROOMS);
      mergeMissingById("films", INITIAL_FILMS);
      mergeMissingById("combofoods", INITIAL_COMBOFOODS);
      mergeMissingById("comments", INITIAL_COMMENTS, (cur, initCm) => {
        if (cur.id === "cm-5" && cur.userName === "spambot_warning" && cur.userId === "usr-3") {
          return { ...cur, userId: initCm.userId };
        }
        return null;
      });

      // Bảo đảm lịch chiếu luôn khớp với ngày hiện tại và bổ sung các suất mới
      const todayStr = getTodayStr(0);
      const hasTodayShowtimes =
        db.showtimes &&
        Array.isArray(db.showtimes) &&
        db.showtimes.some((st) => st.date === todayStr);

      if (!hasTodayShowtimes || !Array.isArray(db.showtimes) || db.showtimes.length === 0) {
        db.showtimes = [...INITIAL_SHOWTIMES];
        changed = true;
      } else {
        mergeMissingById("showtimes", INITIAL_SHOWTIMES);
      }

      // Bảo đảm luôn có đầy đủ đơn vé mẫu (confirmed, used, pending, cancelled)
      mergeMissingById("orders", INITIAL_ORDERS, (cur, initOrd) => {
        if (cur.id === "ord-11" && cur.filmId === "film-16" && cur.orderStatus === "pending") {
          return {
            ...cur,
            filmId: initOrd.filmId,
            filmTitle: initOrd.filmTitle,
            posterUrl: initOrd.posterUrl,
          };
        }
        return null;
      });

      if (changed) {
        localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(db));
      }

      return db;
    } catch (e) {
      console.error("Lỗi parse DB từ localStorage, khởi tạo lại:", e);
    }
  }

  const initial = {
    cities: INITIAL_CITIES,
    categories: INITIAL_CATEGORIES,
    cinemas: INITIAL_CINEMAS,
    rooms: INITIAL_ROOMS,
    films: INITIAL_FILMS,
    users: INITIAL_USERS,
    combofoods: INITIAL_COMBOFOODS,
    promotions: INITIAL_PROMOTIONS,
    banners: INITIAL_BANNERS,
    showtimes: INITIAL_SHOWTIMES,
    comments: INITIAL_COMMENTS,
    orders: INITIAL_ORDERS,
  };
  localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(initial));
  return initial;
}

let subscribers = [];
function notifySubscribers() {
  subscribers.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.error(e);
    }
  });
}

export function subscribeDb(callback) {
  subscribers.push(callback);
  return () => {
    subscribers = subscribers.filter((cb) => cb !== callback);
  };
}

function getDb() {
  return initLocalDb();
}

const SYNC_TABLES = [
  "cities",
  "categories",
  "users",
  "cinemas",
  "rooms",
  "films",
  "combofoods",
  "promotions",
  "showtimes",
  "comments",
  "orders",
];

const DELETE_TABLE_ORDER = [
  "orders",
  "comments",
  "showtimes",
  "rooms",
  "cinemas",
  "films",
  "users",
  "promotions",
  "combofoods",
  "categories",
  "cities",
];

let syncChannel = null;
let syncStartupPromise = null;
let autoSyncTimer = null;
let realtimeRefreshTimer = null;
let syncInFlight = null;
let pendingSyncChanges = {};
let syncRetryDelay = 3000;
let syncStatus = { state: "disabled", error: null, syncedAt: null };
const syncStatusSubscribers = new Set();

function publishSyncStatus(state, error = null) {
  syncStatus = { ...syncStatus, state, error };
  syncStatusSubscribers.forEach((callback) => callback(syncStatus));
}

export function getSupabaseSyncStatus() {
  return { ...syncStatus };
}

export function subscribeSupabaseSyncStatus(callback) {
  syncStatusSubscribers.add(callback);
  callback(getSupabaseSyncStatus());
  return () => {
    syncStatusSubscribers.delete(callback);
  };
}

function cloneDb(db) {
  return JSON.parse(JSON.stringify(db));
}

function getDbChanges(previous, next) {
  const changes = {};
  for (const table of SYNC_TABLES) {
    const previousRows = Array.isArray(previous?.[table]) ? previous[table] : [];
    const nextRows = Array.isArray(next?.[table]) ? next[table] : [];
    const previousById = new Map(previousRows.map((row) => [String(row.id), row]));
    const nextById = new Map(nextRows.map((row) => [String(row.id), row]));
    const upsertIds = new Set();
    const deleteIds = new Set();

    for (const [id, row] of nextById) {
      if (!previousById.has(id) || JSON.stringify(previousById.get(id)) !== JSON.stringify(row)) {
        upsertIds.add(id);
      }
    }
    for (const id of previousById.keys()) {
      if (!nextById.has(id)) deleteIds.add(id);
    }

    if (upsertIds.size || deleteIds.size) changes[table] = { upsertIds, deleteIds };
  }
  return changes;
}

function hasDbChanges(changes) {
  return Object.values(changes).some((change) => change.upsertIds.size || change.deleteIds.size);
}

function mergePendingChanges(changes) {
  for (const [table, change] of Object.entries(changes)) {
    const pending = pendingSyncChanges[table] || {
      upsertIds: new Set(),
      deleteIds: new Set(),
    };
    for (const id of change.upsertIds) {
      pending.upsertIds.add(id);
      pending.deleteIds.delete(id);
    }
    for (const id of change.deleteIds) {
      pending.deleteIds.add(id);
      pending.upsertIds.delete(id);
    }
    pendingSyncChanges[table] = pending;
  }
}

function scheduleAutoSync(changes) {
  if (!hasDbChanges(changes) || !getSupabaseClient()) return;
  mergePendingChanges(changes);
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    void flushAutoSync();
  }, 600);
}

async function flushAutoSync() {
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (syncInFlight) {
    await syncInFlight;
    return hasDbChanges(pendingSyncChanges) ? flushAutoSync() : true;
  }
  if (!hasDbChanges(pendingSyncChanges)) return true;
  if (!getSupabaseClient()) return false;

  const changes = pendingSyncChanges;
  pendingSyncChanges = {};
  const db = cloneDb(getDb());
  publishSyncStatus("syncing");
  syncInFlight = dbService.pushSeedToRemote({ automatic: true, changes, db });

  try {
    await syncInFlight;
    syncRetryDelay = 3000;
    syncStatus = { ...syncStatus, syncedAt: new Date().toISOString() };
    publishSyncStatus("connected");
    return true;
  } catch (error) {
    mergePendingChanges(changes);
    publishSyncStatus("error", error.message || "Không thể đồng bộ dữ liệu lên Supabase.");
    console.error("Supabase auto-sync failed; local changes are queued for retry.", error);
    if (!autoSyncTimer) {
      autoSyncTimer = setTimeout(() => {
        autoSyncTimer = null;
        void flushAutoSync();
      }, syncRetryDelay);
      syncRetryDelay = Math.min(syncRetryDelay * 2, 30000);
    }
    return false;
  } finally {
    syncInFlight = null;
  }
}

function scheduleRealtimeRefresh() {
  if (realtimeRefreshTimer) clearTimeout(realtimeRefreshTimer);
  realtimeRefreshTimer = setTimeout(async () => {
    realtimeRefreshTimer = null;
    try {
      if (syncStartupPromise) await syncStartupPromise;
      if (!(await flushAutoSync())) return;
      publishSyncStatus("syncing");
      await dbService.pullFromRemote({ automatic: true });
      syncStatus = { ...syncStatus, syncedAt: new Date().toISOString() };
      publishSyncStatus("connected");
    } catch (error) {
      publishSyncStatus("error", error.message || "Không thể nhận cập nhật từ Supabase.");
      console.error("Supabase realtime refresh failed.", error);
    }
  }, 350);
}

export async function initializeSupabaseSync() {
  if (syncStartupPromise) return syncStartupPromise;
  const client = getSupabaseClient();
  if (!client) {
    publishSyncStatus("disabled");
    return;
  }

  syncStartupPromise = (async () => {
    publishSyncStatus("connecting");
    if (syncChannel) {
      await client.removeChannel(syncChannel);
      syncChannel = null;
    }

    let channel = client.channel("movix-database-sync");
    for (const table of SYNC_TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        scheduleRealtimeRefresh
      );
    }
    syncChannel = channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        if (syncStatus.state === "connecting") publishSyncStatus("connected");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        const message = error?.message || `Realtime channel status: ${status}`;
        publishSyncStatus("error", message);
        console.error("Supabase Realtime connection failed.", error || status);
      } else if (status === "CLOSED") {
        publishSyncStatus("connecting");
      }
    });

    const initialDb = cloneDb(getDb());
    const result = await dbService.pullFromRemote({ automatic: true });
    if (result.count === 0) {
      saveDb(initialDb, { sync: false });
    }
    localStorage.setItem(STORAGE_KEY_REMOTE_SYNCED, "true");
    syncStatus = { ...syncStatus, syncedAt: new Date().toISOString() };
    publishSyncStatus("connected");
  })();

  try {
    await syncStartupPromise;
  } catch (error) {
    publishSyncStatus("error", error.message || "Không thể khởi tạo đồng bộ Supabase.");
    console.error("Supabase sync initialization failed.", error);
  } finally {
    syncStartupPromise = null;
  }
}

function saveDb(db, { sync = true } = {}) {
  let previous = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY_DB);
    previous = saved ? JSON.parse(saved) : null;
  } catch (error) {
    console.error("Không thể đọc dữ liệu cũ để đồng bộ thay đổi:", error);
  }
  localStorage.setItem(STORAGE_KEY_DB, JSON.stringify(db));
  notifySubscribers();
  if (sync) scheduleAutoSync(getDbChanges(previous, db));
}

function clearCachedAccountData() {
  const db = cloneDb(getDb());
  db.users = [];
  db.orders = [];
  saveDb(db, { sync: false });
}

export const cfService = {
  async getRecommendationsByUser(userId, topN = 5) {
    const uid = encodeURIComponent(String(userId || "guest"));
    const res = await fetch(`/api/recommendations/${uid}?top_n=${topN}`);
    if (!res.ok) throw new Error("Không thể tải gợi ý phim từ hệ thống AI");
    return res.json();
  },
  async getViewerRecommendations(user, limit) {
    const params = new URLSearchParams();
    if (user?.id) params.set("webUserId", String(user.id));
    if (user?.email) params.set("email", String(user.email));
    if (user?.fullName || user?.name) params.set("fullName", String(user.fullName || user.name));
    if (limit) params.set("limit", String(limit));
    const res = await fetch(`/api/cf/viewer-recommendations?${params.toString()}`);
    if (!res.ok) throw new Error("Không thể tải gợi ý phim");
    return res.json();
  },
  async recordActivity(payload) {
    try {
      const res = await fetch("/api/cf/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        notifySubscribers();
        return data;
      }
    } catch (e) {
      console.warn("CF activity sync warning:", e);
    }
    return null;
  },
  async syncCatalog() {
    try {
      const db = getDb();
      await fetch("/api/cf/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          films: db.films || [],
          users: db.users || [],
          orders: db.orders || [],
          comments: db.comments || [],
        }),
      });
    } catch (e) {
      console.warn("CF catalog sync warning:", e);
    }
  },
};

// 3. Database Service API
export const dbService = {
  // Cities & Categories
  getCities() {
    return getDb().cities || [];
  },
  getCategories() {
    return getDb().categories || [];
  },

  // Cinemas
  getCinemas() {
    return getDb().cinemas || [];
  },
  addCinema(data) {
    requireAdminRole("thêm rạp chiếu");
    const db = getDb();
    const newCinema = {
      id: `cin-${Date.now()}`,
      avatar: "🏢",
      ...data,
    };
    db.cinemas.unshift(newCinema);
    saveDb(db);
    return newCinema;
  },
  updateCinema(id, data) {
    requireAdminRole("cập nhật rạp chiếu");
    const db = getDb();
    db.cinemas = db.cinemas.map((c) => (c.id === id ? { ...c, ...data } : c));
    saveDb(db);
  },
  deleteCinema(id) {
    requireAdminRole("xóa rạp chiếu");
    const db = getDb();
    db.cinemas = db.cinemas.filter((c) => c.id !== id);
    saveDb(db);
  },

  // Rooms
  getRooms() {
    return getDb().rooms || [];
  },
  addRoom(data) {
    requireAdminRole("thêm phòng chiếu");
    const db = getDb();
    const newRoom = {
      id: `room-${Date.now()}`,
      seatLayout: [
        { row: "A", count: 12 },
        { row: "B", count: 12 },
        { row: "C", count: 12 },
        { row: "D", count: 12 },
        { row: "E", count: 12 },
        { row: "F", count: 12, vip: true },
        { row: "G", count: 12, vip: true },
      ],
      ...data,
    };
    db.rooms.unshift(newRoom);
    saveDb(db);
    return newRoom;
  },
  updateRoom(id, data) {
    requireAdminRole("cập nhật phòng chiếu");
    const db = getDb();
    db.rooms = db.rooms.map((r) => (r.id === id ? { ...r, ...data } : r));
    saveDb(db);
  },
  deleteRoom(id) {
    requireAdminRole("xóa phòng chiếu");
    const db = getDb();
    const hasShowtimes = (db.showtimes || []).some((st) => st.roomId === id);
    if (hasShowtimes) {
      throw new Error("Không thể xóa phòng chiếu vì phòng đã có suất chiếu. Vui lòng xóa các suất chiếu trước.");
    }
    db.rooms = db.rooms.filter((r) => r.id !== id);
    saveDb(db);
    return true;
  },

  // Films
  resolveFilmGenres(film, customCategories = null) {
    if (!film) return "";
    if (Array.isArray(film.genre) && film.genre.length > 0) {
      return film.genre.join(", ");
    }
    if (typeof film.genre === "string" && film.genre.trim()) {
      return film.genre.trim();
    }
    if (Array.isArray(film.categoryIds) && film.categoryIds.length > 0) {
      const cats = customCategories || getDb().categories || [];
      return film.categoryIds
        .map((cid) => cats.find((c) => c.id === cid)?.title)
        .filter(Boolean)
        .join(", ");
    }
    return "";
  },
  getFilms() {
    const db = getDb();
    const cats = db.categories || [];
    return (db.films || []).map((f) => ({
      ...f,
      genre: this.resolveFilmGenres(f, cats),
    }));
  },
  getFilm(id) {
    const db = getDb();
    const cats = db.categories || [];
    const found = (db.films || []).find((f) => f.id === id);
    if (!found) return undefined;
    return {
      ...found,
      genre: this.resolveFilmGenres(found, cats),
    };
  },
  addFilm(data) {
    requireAdminRole("thêm phim mới");
    const db = getDb();
    const newFilm = {
      id: `film-${Date.now()}`,
      rating: 8.5,
      thumbnail: "🎬",
      format: "2D, 3D",
      status: "Đang chiếu",
      releaseDate: new Date().toISOString().slice(0, 10),
      ...data,
    };
    db.films.unshift(newFilm);
    saveDb(db);
    cfService.syncCatalog();
    return newFilm;
  },
  updateFilm(id, data) {
    requireAdminRole("chỉnh sửa thông tin phim");
    const db = getDb();
    db.films = db.films.map((f) => (f.id === id ? { ...f, ...data } : f));
    saveDb(db);
    cfService.syncCatalog();
  },
  deleteFilm(id) {
    requireAdminRole("xóa phim");
    const db = getDb();
    db.films = db.films.filter((f) => f.id !== id);
    saveDb(db);
    cfService.syncCatalog();
  },

  // Showtimes
  getShowtimes() {
    return getDb().showtimes || [];
  },
  addShowtime(data) {
    requireAdminRole("tạo suất chiếu");
    const db = getDb();
    const newShowtime = {
      id: `st-${Date.now()}`,
      seatsBooked: [],
      status: "Đang hoạt động",
      ...data,
    };
    db.showtimes.unshift(newShowtime);
    saveDb(db);
    return newShowtime;
  },
  updateShowtime(id, data) {
    requireAdminRole("chỉnh sửa suất chiếu");
    const db = getDb();
    db.showtimes = db.showtimes.map((s) => (s.id === id ? { ...s, ...data } : s));
    saveDb(db);
  },
  deleteShowtime(id) {
    requireAdminRole("xóa suất chiếu");
    const db = getDb();
    const target = (db.showtimes || []).find((s) => s.id === id);
    if (target && target.seatsBooked && target.seatsBooked.length > 0) {
      throw new Error("Không thể xóa suất chiếu đã có vé đặt.");
    }
    const hasActiveOrders = (db.orders || []).some(
      (o) => o.showtimeId === id && o.orderStatus !== "cancelled"
    );
    if (hasActiveOrders) {
      throw new Error("Không thể xóa suất chiếu đã có vé đặt.");
    }
    db.showtimes = db.showtimes.filter((s) => s.id !== id);
    saveDb(db);
    return true;
  },

  // Users
  getUsers() {
    return getDb().users || [];
  },
  getUser(id) {
    return getDb().users.find((u) => u.id === id);
  },
  getUserByIdentity(identity) {
    if (!identity) return null;
    const clean = identity.trim().toLowerCase();
    return (getDb().users || []).find(
      (u) =>
        u.email?.toLowerCase() === clean ||
        u.username?.toLowerCase() === clean ||
        u.phone === clean
    );
  },
  addUser(data) {
    requireAdminRole("tạo tài khoản người dùng/nhân viên");
    throw new Error("Tài khoản phải được tạo/invited trong Supabase Auth; không thể tạo mật khẩu từ ứng dụng.");
  },
  async updateUser(id, data) {
    const cur = authService.getCurrentUser();
    if (!cur || cur.id !== id) {
      requireAdminRole("cập nhật thông tin người dùng");
      throw new Error("Thông tin vai trò chỉ được quản lý trong Supabase Auth.");
    }
    const columnMap = {
      fullName: "full_name",
      username: "username",
      phone: "phone",
      address: "address",
      avatar: "avatar",
    };
    const profilePatch = {};
    for (const [field, value] of Object.entries(data || {})) {
      if (!columnMap[field]) throw new Error(`Không được phép cập nhật trường tài khoản "${field}".`);
      profilePatch[columnMap[field]] = value;
    }
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase Auth.");
    const { data: updatedProfile, error } = await client
      .from("users")
      .update(profilePatch)
      .eq("auth_user_id", cur.authUserId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updatedProfile) throw new Error("Không tìm thấy hồ sơ của tài khoản để cập nhật.");
    const db = getDb();
    db.users = db.users.map((u) => (u.id === id ? { ...u, ...data } : u));
    saveDb(db, { sync: false });
  },
  toggleLockUser(id) {
    requireAdminRole("khóa/mở khóa tài khoản");
    throw new Error("Khóa hoặc mở khóa tài khoản cần thực hiện trong Supabase Auth Dashboard.");
  },
  deleteUser(id) {
    requireAdminRole("xóa tài khoản người dùng");
    throw new Error("Xóa tài khoản cần thực hiện trong Supabase Auth Dashboard.");
  },

  // Comments & Moderation
  getComments() {
    return getDb().comments || [];
  },
  hasUserWatchedFilm(user, filmId) {
    if (!user || !filmId) return false;
    const db = getDb();
    return (db.orders || []).some(
      (o) => isOrderMatchingUser(o, user) && o.filmId === filmId && isWatchedOrderStatus(o.orderStatus)
    );
  },
  getUserPendingOrderForFilm(user, filmId) {
    if (!user || !filmId) return null;
    const db = getDb();
    return (
      (db.orders || []).find(
        (o) => isOrderMatchingUser(o, user) && o.filmId === filmId && o.orderStatus === "pending"
      ) || null
    );
  },
  getUserWatchHistory(user) {
    if (!user) return [];
    const db = getDb();
    const films = db.films || [];
    const comments = db.comments || [];
    return (db.orders || [])
      .filter((o) => isOrderMatchingUser(o, user) && isWatchedOrderStatus(o.orderStatus))
      .map((o) => {
        const film = films.find((f) => f.id === o.filmId);
        const review = comments.find(
          (c) =>
            c.filmId === o.filmId &&
            ((user.id && c.userId === user.id) ||
              ((user.fullName || user.name) &&
                c.userName?.trim().toLowerCase() === (user.fullName || user.name).trim().toLowerCase()))
        );
        return {
          orderId: o.id,
          ticketCode: o.ticketCode,
          filmId: o.filmId,
          filmTitle: o.filmTitle || film?.title || "Phim Movix",
          posterUrl: o.posterUrl || film?.posterUrl || film?.thumbnail || "",
          genre: film?.genre || "",
          duration: film?.duration || 120,
          cinemaName: o.cinemaName,
          roomName: o.roomName,
          showtimeDate: o.showtimeDate,
          showtimeTime: o.showtimeTime,
          seats: o.seats || [],
          orderStatus: o.orderStatus,
          approvedBy: o.approvedBy || null,
          checkedInBy: o.checkedInBy || null,
          watchedAt: o.checkedInAt || o.approvedAt || o.watchedAt || o.createdAt,
          review: review || null,
        };
      })
      .sort((a, b) => new Date(b.watchedAt || 0).getTime() - new Date(a.watchedAt || 0).getTime());
  },
  getAllWatchHistory() {
    const db = getDb();
    const films = db.films || [];
    const users = db.users || [];
    const comments = db.comments || [];
    return (db.orders || [])
      .filter((o) => isWatchedOrderStatus(o.orderStatus))
      .map((o) => {
        const film = films.find((f) => f.id === o.filmId);
        const matchedUser = users.find((u) => isOrderMatchingUser(o, u));
        const review = comments.find(
          (c) =>
            c.filmId === o.filmId &&
            ((o.userId && c.userId === o.userId) ||
              (o.userName && c.userName?.trim().toLowerCase() === o.userName.trim().toLowerCase()))
        );
        return {
          orderId: o.id,
          ticketCode: o.ticketCode,
          userId: o.userId || matchedUser?.id || "",
          userName: o.userName || matchedUser?.fullName || "Khán giả",
          phone: o.phone || matchedUser?.phone || "",
          email: o.email || matchedUser?.email || "",
          filmId: o.filmId,
          filmTitle: o.filmTitle || film?.title || "Phim Movix",
          posterUrl: o.posterUrl || film?.posterUrl || "",
          genre: film?.genre || "",
          cinemaName: o.cinemaName,
          roomName: o.roomName,
          showtimeDate: o.showtimeDate,
          showtimeTime: o.showtimeTime,
          seats: o.seats || [],
          orderStatus: o.orderStatus,
          approvedBy: o.approvedBy || null,
          checkedInBy: o.checkedInBy || null,
          watchedAt: o.checkedInAt || o.approvedAt || o.watchedAt || o.createdAt,
          review: review || null,
        };
      })
      .sort((a, b) => new Date(b.watchedAt || 0).getTime() - new Date(a.watchedAt || 0).getTime());
  },
  addComment(data) {
    const db = getDb();
    const curUser = authService.getCurrentUser();
    const targetUser = curUser || (db.users || []).find((u) => u.id === data.userId) || null;
    if (!targetUser || !this.hasUserWatchedFilm(targetUser, data.filmId)) {
      throw new Error(
        "Chỉ khán giả đã xem phim (có vé đã được nhân viên duyệt hoặc check-in) mới được phép đánh giá bộ phim này!"
      );
    }

    const newComment = {
      id: `cm-${Date.now()}`,
      report: false,
      reportedBy: null,
      reportReason: null,
      verifiedWatch: true,
      createdAt: new Date().toISOString(),
      ...data,
    };
    db.comments.unshift(newComment);
    saveDb(db);
    const targetFilm = (db.films || []).find((f) => f.id === data.filmId);
    const syncedUser = (db.users || []).find((u) => u.id === (data.userId || targetUser.id)) || targetUser;
    if (syncedUser) {
      cfService.recordActivity({
        web_user_id: data.userId || syncedUser.id,
        email: syncedUser.email,
        full_name: data.userName || syncedUser.fullName || syncedUser.name,
        web_film_id: data.filmId,
        film_title: data.filmTitle || targetFilm?.title,
        category_ids: targetFilm?.categoryIds,
        genres: targetFilm?.genre,
        description: targetFilm?.description,
        event_type: "rated",
        rating: Number(data.rate) || 5,
        comment: data.content || "",
      });
    }
    return newComment;
  },
  reportComment(id, reason, reportedByName = "Người dùng") {
    const db = getDb();
    db.comments = db.comments.map((c) =>
      c.id === id ? { ...c, report: true, reportReason: reason, reportedBy: reportedByName } : c
    );
    saveDb(db);
  },
  resolveCommentReport(id, action) {
    // action: 'delete' (duyệt gỡ bình luận vi phạm) or 'dismiss' (từ chối báo cáo, giữ bình luận)
    const db = getDb();
    if (action === "delete") {
      db.comments = db.comments.filter((c) => c.id !== id);
    } else {
      db.comments = db.comments.map((c) =>
        c.id === id ? { ...c, report: false, reportReason: null, reportedBy: null } : c
      );
    }
    saveDb(db);
  },

  // Promotions
  getPromotions() {
    return getDb().promotions || [];
  },
  addPromotion(data) {
    requireAdminRole("tạo khuyến mãi");
    const db = getDb();
    const newPromo = {
      id: `pr-${Date.now()}`,
      usedCount: 0,
      status: "Đang hoạt động",
      category: "Vé xem phim",
      ...data,
    };
    db.promotions.unshift(newPromo);
    saveDb(db);
    return newPromo;
  },
  updatePromotion(id, data) {
    requireAdminRole("cập nhật khuyến mãi");
    const db = getDb();
    db.promotions = db.promotions.map((p) => (p.id === id ? { ...p, ...data } : p));
    saveDb(db);
  },
  deletePromotion(id) {
    requireAdminRole("xóa khuyến mãi");
    const db = getDb();
    db.promotions = db.promotions.filter((p) => p.id !== id);
    saveDb(db);
  },
  validatePromo(code, subtotal = 0) {
    const db = getDb();
    const cleanCode = (code || "").trim().toUpperCase();
    if (!cleanCode) {
      return { valid: false, message: "Vui lòng nhập mã khuyến mãi!" };
    }

    const promo = (db.promotions || []).find((p) => {
      if (!p.code) return false;
      const matchCode = p.code.trim().toUpperCase() === cleanCode;
      const statusLower = (p.status || "").toLowerCase();
      const isActive = statusLower.includes("hoạt động") || statusLower.includes("active") || !p.status;
      return matchCode && isActive;
    });

    if (!promo) {
      return { valid: false, message: `Mã khuyến mãi "${cleanCode}" không tồn tại hoặc đã ngưng áp dụng!` };
    }

    // Kiểm tra thời hạn
    const today = new Date().toISOString().slice(0, 10);
    if (promo.startDate && promo.startDate > today) {
      return { valid: false, message: `Mã "${cleanCode}" chỉ có hiệu lực từ ngày ${promo.startDate}!` };
    }
    if (promo.endDate && promo.endDate < today) {
      return { valid: false, message: `Mã "${cleanCode}" đã hết hạn sử dụng vào ngày ${promo.endDate}!` };
    }

    // Kiểm tra lượt dùng
    if (promo.usageLimit && (promo.usedCount || 0) >= promo.usageLimit) {
      return { valid: false, message: `Mã "${cleanCode}" đã đạt giới hạn lượt sử dụng trên hệ thống!` };
    }

    // Tính toán số tiền được giảm
    let discountAmount = 0;
    if (promo.discountPercent) {
      discountAmount = Math.round((subtotal * Number(promo.discountPercent)) / 100);
      if (promo.maxDiscount) {
        discountAmount = Math.min(discountAmount, Number(promo.maxDiscount));
      }
    } else if (promo.maxDiscount) {
      discountAmount = Math.min(Number(promo.maxDiscount), subtotal);
    }

    discountAmount = Math.max(0, Math.min(discountAmount, subtotal));

    return {
      valid: true,
      promo,
      discountAmount,
      message: `Áp dụng thành công mã ${promo.code}: Giảm ${promo.discountPercent || 0}%`,
    };
  },

  // Banners Quảng cáo & Khuyến mãi
  getBanners() {
    return getDb().banners || [];
  },
  addBanner(data) {
    requireAdminRole("thêm banner quảng cáo");
    const db = getDb();
    const newBanner = {
      id: `bn-${Date.now()}`,
      badge: "ƯU ĐÃI",
      badgeColor: "var(--brand-600)",
      bgGradient: "linear-gradient(135deg, #1e1b4b, #312e81)",
      ...data,
    };
    db.banners.unshift(newBanner);
    saveDb(db);
    return newBanner;
  },
  updateBanner(id, data) {
    requireAdminRole("cập nhật banner quảng cáo");
    const db = getDb();
    db.banners = (db.banners || []).map((b) => (b.id === id ? { ...b, ...data } : b));
    saveDb(db);
  },
  deleteBanner(id) {
    requireAdminRole("xóa banner quảng cáo");
    const db = getDb();
    db.banners = (db.banners || []).filter((b) => b.id !== id);
    saveDb(db);
  },

  // Combo foods
  getComboFoods() {
    return getDb().combofoods || [];
  },
  addComboFood(data) {
    requireAdminRole("thêm combo bắp nước");
    const db = getDb();
    const newCombo = {
      id: `cb-${Date.now()}`,
      image: "🍿",
      status: "active",
      ...data,
    };
    db.combofoods.unshift(newCombo);
    saveDb(db);
    return newCombo;
  },

  // Orders / Bookings
  getOrders() {
    return getDb().orders || [];
  },
  async createOrder(data) {
    const user = authService.getCurrentUser();
    if (!user) {
      throw new Error("Vui lòng đăng nhập để đặt vé.");
    }
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase.");
    const seatKeys = (data.seats || []).map((seat) => typeof seat === "string" ? seat : seat.seatKey);
    const { data: result, error } = await client.rpc("movix_create_order", {
      p_showtime_id: data.showtimeId,
      p_seat_keys: seatKeys,
      p_combo_quantities: (data.comboFoods || []).map((item) => ({
        id: item.id || item.comboId,
        quantity: item.quantity,
      })),
      p_promotion_code: data.promotionCode || null,
      p_payment_method: data.paymentMethod || "VietQR",
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.id) throw new Error("Supabase không trả về thông tin đơn vé.");

    const ticketCode = row.ticket_code;
    const newOrder = {
      id: row.id,
      ticketCode,
      ticketQrUrl: row.ticket_qr_url || "",
      orderStatus: row.order_status,
      paymentStatus: row.payment_status,
      createdAt: row.created_at,
      userId: row.user_id,
      userName: row.user_name || "",
      email: row.email || "",
      phone: row.phone || "",
      filmId: row.film_id || "",
      filmTitle: row.film_title || "",
      posterUrl: row.poster_url || "",
      cinemaId: row.cinema_id || "",
      cinemaName: row.cinema_name || "",
      roomName: row.room_name || "",
      city: row.city || "",
      showtimeId: row.showtime_id || "",
      showtimeDate: row.showtime_date || "",
      showtimeTime: row.showtime_time || "",
      seats: row.seats || [],
      comboFoods: row.combo_foods || [],
      seatSubtotal: Number(row.seat_subtotal || 0),
      comboSubtotal: Number(row.combo_subtotal || 0),
      promotionCode: row.promotion_code || null,
      discountAmount: Number(row.discount_amount || 0),
      totalAmount: Number(row.total_amount || 0),
      paymentMethod: row.payment_method,
    };
    const db = getDb();
    const bookedKeys = (row.seats || []).map((seat) => seat.seatKey);
    db.showtimes = db.showtimes.map((showtime) =>
      showtime.id === row.showtime_id
        ? { ...showtime, seatsBooked: [...new Set([...(showtime.seatsBooked || []), ...bookedKeys])] }
        : showtime
    );
    if (row.promotion_code) {
      db.promotions = db.promotions.map((promo) =>
        promo.code === row.promotion_code ? { ...promo, usedCount: (promo.usedCount || 0) + 1 } : promo
      );
    }
    db.orders.unshift(newOrder);
    saveDb(db, { sync: false });
    const orderedFilm = (db.films || []).find((film) => film.id === row.film_id);
    cfService.recordActivity({
      web_user_id: row.user_id,
      email: row.email,
      full_name: row.user_name,
      web_film_id: row.film_id,
      film_title: row.film_title || orderedFilm?.title,
      category_ids: orderedFilm?.categoryIds,
      genres: orderedFilm?.genre,
      description: orderedFilm?.description,
      event_type: "booked",
      order_id: newOrder.id,
    });
    return newOrder;
  },
  async cancelOrder(id) {
    const client = getSupabaseClient();
    if (!client) throw new Error("Chưa cấu hình Supabase.");
    const { error } = await client.rpc("movix_cancel_order", { p_order_id: id });
    if (error) throw new Error(error.message);
    const db = getDb();
    const order = db.orders.find((item) => item.id === id);
    if (!order) return true;
    const releasedSeats = new Set((order.seats || []).map((seat) => typeof seat === "string" ? seat : seat.seatKey));
    db.showtimes = db.showtimes.map((showtime) =>
      showtime.id === order.showtimeId
        ? { ...showtime, seatsBooked: (showtime.seatsBooked || []).filter((key) => !releasedSeats.has(key)) }
        : showtime
    );
    db.orders = db.orders.map((item) =>
      item.id === id ? { ...item, orderStatus: "cancelled", updatedAt: new Date().toISOString() } : item
    );
    saveDb(db, { sync: false });
    return true;
  },
  updateOrderStatus(id, newStatus, actorName) {
    const curUser = authService.getCurrentUser();
    if (!authService.isStaffOrAdmin(curUser)) {
      throw new Error("Chỉ nhân viên hoặc quản trị viên đã xác thực mới được cập nhật trạng thái đơn vé.");
    }
    const db = getDb();
    const prevOrder = db.orders.find((o) => o.id === id);
    if (!prevOrder) return null;

    const currentActor = actorName || curUser?.fullName || curUser?.name || "Nhân viên Movix";
    const nowIso = new Date().toISOString();

    // BUG_ORD_01: Hủy đơn hoàn trả ghế về trạng thái trống
    if (newStatus === "cancelled" && prevOrder.orderStatus !== "cancelled") {
      if (prevOrder.showtimeId && prevOrder.seats && prevOrder.seats.length > 0) {
        const releasedKeys = prevOrder.seats.map((s) => (typeof s === "string" ? s : s.seatKey));
        db.showtimes = db.showtimes.map((st) => {
          if (st.id === prevOrder.showtimeId && st.seatsBooked) {
            return {
              ...st,
              seatsBooked: st.seatsBooked.filter((k) => !releasedKeys.includes(k)),
            };
          }
          return st;
        });
      }
    }

    const patch = { orderStatus: newStatus, updatedAt: nowIso };
    if (newStatus === "confirmed") {
      patch.paymentStatus = "paid";
      patch.approvedBy = currentActor;
      patch.approvedAt = nowIso;
      patch.watchedAt = prevOrder.watchedAt || nowIso;
    } else if (newStatus === "used") {
      patch.paymentStatus = "paid";
      patch.checkedInBy = currentActor;
      patch.checkedInAt = nowIso;
      patch.redeemedAt = nowIso;
      patch.watchedAt = prevOrder.watchedAt || nowIso;
    } else if (newStatus === "cancelled") {
      patch.cancelledBy = currentActor;
      patch.cancelledAt = nowIso;
    }

    db.orders = db.orders.map((o) => (o.id === id ? { ...o, ...patch } : o));
    saveDb(db);
    if (newStatus === "confirmed" || newStatus === "used") {
      const targetFilm = (db.films || []).find((f) => f.id === prevOrder.filmId);
      cfService.recordActivity({
        web_user_id: prevOrder.userId,
        email: prevOrder.email,
        full_name: prevOrder.userName,
        web_film_id: prevOrder.filmId,
        film_title: prevOrder.filmTitle || targetFilm?.title,
        category_ids: targetFilm?.categoryIds,
        genres: targetFilm?.genre,
        event_type: newStatus === "used" ? "order_used" : "order_confirmed",
        order_id: prevOrder.id,
      });
    } else if (newStatus === "cancelled") {
      cfService.syncCatalog();
    }
    return db.orders.find((o) => o.id === id);
  },
  deleteOrder(id) {
    requireAdminRole("xóa vĩnh viễn đơn hàng");
    const db = getDb();
    const prevOrder = db.orders.find((o) => o.id === id);
    if (prevOrder && prevOrder.orderStatus !== "cancelled") {
      if (prevOrder.showtimeId && prevOrder.seats && prevOrder.seats.length > 0) {
        const releasedKeys = prevOrder.seats.map((s) => (typeof s === "string" ? s : s.seatKey));
        db.showtimes = db.showtimes.map((st) => {
          if (st.id === prevOrder.showtimeId && st.seatsBooked) {
            return {
              ...st,
              seatsBooked: st.seatsBooked.filter((k) => !releasedKeys.includes(k)),
            };
          }
          return st;
        });
      }
    }
    db.orders = db.orders.filter((o) => o.id !== id);
    saveDb(db);
    return true;
  },

  // Data management
  exportDataJSON() {
    return JSON.stringify(getDb(), null, 2);
  },
  importDataJSON(jsonString) {
    requireAdminRole("nhập dữ liệu hệ thống (Import JSON)");
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && typeof parsed === "object") {
        saveDb(parsed);
        return { success: true };
      }
      return { success: false, message: "Dữ liệu JSON không hợp lệ." };
    } catch (e) {
      return { success: false, message: e.message };
    }
  },
  resetDefaultData() {
    requireAdminRole("khôi phục dữ liệu mặc định");
    const previous = cloneDb(getDb());
    localStorage.removeItem(STORAGE_KEY_DB);
    const fresh = initLocalDb();
    notifySubscribers();
    scheduleAutoSync(getDbChanges(previous, fresh));
    return fresh;
  },

  // Remote Supabase Test & Sync helpers (Đầy đủ 11 bảng CSDL Movix)
  async testRemoteConnection() {
    const client = getSupabaseClient();
    if (!client) {
      return { ok: false, error: "Chưa cấu hình Supabase Project URL hoặc Anon/Publishable Key." };
    }
    try {
      const { data, error } = await client.from("films").select("id, title").limit(3);
      if (error) {
        return { ok: false, error: error.message };
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message || "Không thể kết nối đến Supabase." };
    }
  },

  async pushSeedToRemote({ automatic = false, changes = null, db: dbSnapshot = null } = {}) {
    if (!automatic) {
      requireAdminRole("đồng bộ dữ liệu lên Supabase");
      throw new Error("Đã tắt đồng bộ hàng loạt. Dữ liệu tài khoản và đơn vé chỉ được ghi qua Auth/RPC an toàn.");
    }
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Chưa cấu hình Supabase Project URL và Anon/Publishable Key.");
    }
    const db = dbSnapshot || getDb();
    const catTitleMap = new Map((db.categories || []).map((c) => [c.id, c.title]));

    const upsertTable = async (table, rows) => {
      const selectedRows = changes
        ? rows.filter((row) => changes[table]?.upsertIds.has(String(row.id)))
        : rows;
      if (!selectedRows || selectedRows.length === 0) return 0;
      const chunkSize = 100;
      for (let i = 0; i < selectedRows.length; i += chunkSize) {
        const chunk = selectedRows.slice(i, i + chunkSize);
        const { error } = await client.from(table).upsert(chunk, { onConflict: "id" });
        if (error) {
          throw new Error(`Lỗi bảng "${table}": ${error.message}`);
        }
      }
      return selectedRows.length;
    };

    const validCityIds = new Set((db.cities || []).map((c) => c.id));
    const validCinemaIds = new Set((db.cinemas || []).map((c) => c.id));
    const validRoomIds = new Set((db.rooms || []).map((r) => r.id));
    const validFilmIds = new Set((db.films || []).map((f) => f.id));
    const validUserIds = new Set((db.users || []).map((u) => u.id));
    const validShowtimeIds = new Set((db.showtimes || []).map((s) => s.id));

    const breakdown = {};

    breakdown.cities = await upsertTable(
      "cities",
      (db.cities || []).map((c) => ({ id: c.id, name: c.name }))
    );

    breakdown.categories = await upsertTable(
      "categories",
      (db.categories || []).map((c) => ({ id: c.id, title: c.title }))
    );

    breakdown.cinemas = await upsertTable(
      "cinemas",
      (db.cinemas || []).map((c) => ({
        id: c.id,
        name: c.name,
        address: c.address || "",
        hotline: c.hotline || null,
        amenities: Array.isArray(c.amenities) ? c.amenities : [],
        status: c.status || "Hoạt động",
        avatar: c.avatar || null,
        banner: c.banner || null,
        description: c.description || null,
        city_id: validCityIds.has(c.cityId) ? c.cityId : null,
      }))
    );

    breakdown.rooms = await upsertTable(
      "rooms",
      (db.rooms || []).map((r) => ({
        id: r.id,
        cinema_id: validCinemaIds.has(r.cinemaId) ? r.cinemaId : null,
        name: r.name,
        seat_layout: Array.isArray(r.seatLayout) ? r.seatLayout : [],
      }))
    );

    breakdown.films = await upsertTable(
      "films",
      (db.films || []).map((f) => {
        const computedGenre =
          f.genre ||
          (Array.isArray(f.categoryIds)
            ? f.categoryIds.map((id) => catTitleMap.get(id)).filter(Boolean).join(", ")
            : "");
        return {
          id: f.id,
          title: f.title,
          other_titles: Array.isArray(f.otherTitles) ? f.otherTitles : [],
          category_ids: Array.isArray(f.categoryIds) ? f.categoryIds : [],
          genre: computedGenre || null,
          actors: Array.isArray(f.actors) ? f.actors : [],
          directors: Array.isArray(f.directors) ? f.directors : [],
          rating: Number(f.rating || 8.0),
          release_date: f.releaseDate || null,
          duration: Number(f.duration || 120),
          age_rating: f.ageRating || "P",
          trailer: f.trailer || null,
          thumbnail: f.thumbnail || f.posterUrl || null,
          poster_url: f.posterUrl || f.thumbnail || null,
          backdrop_url: f.backdropUrl || f.posterUrl || null,
          format: f.format || "2D Digital",
          language: f.language || "Tiếng Anh - Phụ đề Tiếng Việt",
          subtitles: f.subtitles || "Phụ đề Tiếng Việt",
          description: f.description || "",
          status: f.status || "Đang chiếu",
        };
      })
    );

    breakdown.combofoods = await upsertTable(
      "combofoods",
      (db.combofoods || []).map((cb) => ({
        id: cb.id,
        name: cb.name,
        image: cb.image || null,
        price: Number(cb.price || 0),
        description: cb.description || null,
        status: cb.status || "active",
      }))
    );

    breakdown.promotions = await upsertTable(
      "promotions",
      (db.promotions || []).map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title || null,
        description: p.description || null,
        discount_percent: Number(p.discountPercent || 0),
        max_discount: Number(p.maxDiscount || 0),
        start_date: p.startDate || getTodayStr(0),
        end_date: p.endDate || getTodayStr(30),
        usage_limit: Number(p.usageLimit || 100),
        used_count: Number(p.usedCount || 0),
        status: p.status || "Đang hoạt động",
        category: p.category || "Vé xem phim",
        film_title: p.filmTitle || "Tất cả phim",
        banner_url: p.bannerUrl || null,
      }))
    );

    breakdown.showtimes = await upsertTable(
      "showtimes",
      (db.showtimes || [])
        .filter((s) => validFilmIds.has(s.filmId) && validCinemaIds.has(s.cinemaId) && validRoomIds.has(s.roomId))
        .map((s) => ({
          id: s.id,
          film_id: s.filmId,
          cinema_id: s.cinemaId,
          room_id: s.roomId,
          date: s.date || getTodayStr(0),
          start_time: s.startTime || "19:00",
          end_time: s.endTime || null,
          base_price: Number(s.basePrice || 85000),
          total_seats: Number(s.totalSeats || 96),
          seat_types: s.seatTypes || { vip_extra: 15000, couple_price: 150000 },
          seats_booked: Array.isArray(s.seatsBooked) ? s.seatsBooked : [],
          status: s.status || "Đang hoạt động",
        }))
    );

    breakdown.comments = await upsertTable(
      "comments",
      (db.comments || [])
        .filter((cm) => validUserIds.has(cm.userId) && validFilmIds.has(cm.filmId))
        .map((cm) => ({
          id: cm.id,
          user_id: cm.userId,
          user_name: cm.userName || null,
          avatar: cm.avatar || null,
          film_id: cm.filmId,
          film_title: cm.filmTitle || null,
          rate: Math.max(1, Math.min(5, Math.round(Number(cm.rate || 5)))),
          content: cm.content || "",
          verified_watch: Boolean(cm.verifiedWatch),
          report: Boolean(cm.report),
          reported_by: cm.reportedBy || null,
          report_reason: cm.reportReason || null,
          created_at: cm.createdAt || new Date().toISOString(),
        }))
    );

    breakdown.orders = await upsertTable(
      "orders",
      (db.orders || []).map((o) => ({
        id: o.id,
        ticket_code: o.ticketCode,
        user_id: validUserIds.has(o.userId) ? o.userId : null,
        user_name: o.userName || null,
        phone: o.phone || null,
        email: o.email || null,
        film_id: validFilmIds.has(o.filmId) ? o.filmId : null,
        film_title: o.filmTitle || null,
        poster_url: o.posterUrl || null,
        cinema_id: validCinemaIds.has(o.cinemaId) ? o.cinemaId : null,
        cinema_name: o.cinemaName || null,
        room_name: o.roomName || null,
        city: o.city || null,
        showtime_id: validShowtimeIds.has(o.showtimeId) ? o.showtimeId : null,
        showtime_date: o.showtimeDate || null,
        showtime_time: o.showtimeTime || null,
        seats: Array.isArray(o.seats) ? o.seats : [],
        combo_foods: Array.isArray(o.comboFoods) ? o.comboFoods : [],
        seat_subtotal: Number(o.seatSubtotal || 0),
        combo_subtotal: Number(o.comboSubtotal || 0),
        promotion_code: o.promotionCode || null,
        discount_amount: Number(o.discountAmount || 0),
        total_amount: Number(o.totalAmount || 0),
        ticket_qr_url: o.ticketQrUrl || null,
        payment_method: o.paymentMethod || "PayOS",
        payment_status: o.paymentStatus || "paid",
        order_status: o.orderStatus || "confirmed",
        approved_by: o.approvedBy || null,
        approved_at: o.approvedAt || null,
        checked_in_by: o.checkedInBy || null,
        checked_in_at: o.checkedInAt || null,
        cancelled_by: o.cancelledBy || null,
        cancelled_at: o.cancelledAt || null,
        watched_at: o.watchedAt || null,
        redeemed_at: o.redeemedAt || null,
        created_at: o.createdAt || new Date().toISOString(),
      }))
    );

    for (const table of DELETE_TABLE_ORDER) {
      if (table === "users") continue;
      const ids = [...(changes?.[table]?.deleteIds || [])];
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await client.from(table).delete().in("id", ids.slice(i, i + 100));
        if (error) throw new Error(`Lỗi xóa dữ liệu bảng "${table}": ${error.message}`);
      }
      if (ids.length) breakdown[table] = Number(breakdown[table] || 0) + ids.length;
    }

    const totalCount = Object.values(breakdown).reduce((sum, n) => sum + Number(n || 0), 0);
    return { ok: true, count: totalCount, breakdown };
  },

  async pullFromRemote({ automatic = false } = {}) {
    if (!automatic) requireAdminRole("tải dữ liệu từ Supabase");
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Chưa cấu hình Supabase Project URL và Key.");
    }

    const localBeforePull = cloneDb(getDb());
    const fetchTable = async (table) => {
      const { data, error } = await client
        .from(table)
        .select(table === "users" ? USER_PROFILE_COLUMNS : "*");
      if (error) throw new Error(`Lỗi đọc bảng "${table}": ${error.message}`);
      return Array.isArray(data) ? data : [];
    };
    const fetchProtectedTable = (table) =>
      authService.getCurrentUser() ? fetchTable(table) : Promise.resolve([]);

    const [
      citiesRaw,
      categoriesRaw,
      usersRaw,
      cinemasRaw,
      roomsRaw,
      filmsRaw,
      combofoodsRaw,
      promotionsRaw,
      showtimesRaw,
      commentsRaw,
      ordersRaw,
    ] = await Promise.all([
      fetchTable("cities"),
      fetchTable("categories"),
      fetchProtectedTable("users"),
      fetchTable("cinemas"),
      fetchTable("rooms"),
      fetchTable("films"),
      fetchTable("combofoods"),
      fetchTable("promotions"),
      fetchTable("showtimes"),
      fetchTable("comments"),
      fetchProtectedTable("orders"),
    ]);

    const db = getDb();
    const concurrentChanges = getDbChanges(localBeforePull, db);
    const breakdown = {};

    if (citiesRaw.length > 0 || automatic) {
      db.cities = citiesRaw.map((c) => ({ id: c.id, name: c.name }));
      breakdown.cities = db.cities.length;
    }
    if (categoriesRaw.length > 0 || automatic) {
      db.categories = categoriesRaw.map((c) => ({ id: c.id, title: c.title }));
      breakdown.categories = db.categories.length;
    }
    if (usersRaw.length > 0 || automatic) {
      db.users = usersRaw.map((u) => ({
        id: u.id,
        authUserId: u.auth_user_id || null,
        username: u.username || "",
        fullName: u.full_name || u.username || "",
        email: u.email,
        phone: u.phone || "",
        address: u.address || "",
        avatar: u.avatar || "",
        role: u.role === "member" ? "customer" : u.role || "customer",
        status: u.status || "active",
        point: Number(u.point || 0),
        tier: u.tier || "Thành viên",
      }));
      breakdown.users = db.users.length;
    }
    if (cinemasRaw.length > 0 || automatic) {
      db.cinemas = cinemasRaw.map((c) => ({
        id: c.id,
        name: c.name,
        address: c.address || "",
        hotline: c.hotline || "",
        amenities: Array.isArray(c.amenities) ? c.amenities : [],
        status: c.status || "Hoạt động",
        avatar: c.avatar || "",
        banner: c.banner || "",
        cityId: c.city_id || "",
        description: c.description || "",
      }));
      breakdown.cinemas = db.cinemas.length;
    }
    if (roomsRaw.length > 0 || automatic) {
      db.rooms = roomsRaw.map((r) => ({
        id: r.id,
        cinemaId: r.cinema_id || "",
        name: r.name,
        seatLayout: Array.isArray(r.seat_layout) ? r.seat_layout : [],
      }));
      breakdown.rooms = db.rooms.length;
    }
    if (filmsRaw.length > 0 || automatic) {
      const catTitleMap = new Map((db.categories || []).map((c) => [c.id, c.title]));
      db.films = filmsRaw.map((f) => {
        const catIds = Array.isArray(f.category_ids) ? f.category_ids : [];
        return {
          id: f.id,
          title: f.title,
          otherTitles: Array.isArray(f.other_titles) ? f.other_titles : [],
          categoryIds: catIds,
          genre: f.genre || catIds.map((id) => catTitleMap.get(id)).filter(Boolean).join(", "),
          actors: Array.isArray(f.actors) ? f.actors : [],
          directors: Array.isArray(f.directors) ? f.directors : [],
          rating: Number(f.rating || 8.0),
          releaseDate: f.release_date || "",
          duration: Number(f.duration || 120),
          ageRating: f.age_rating || "P",
          trailer: f.trailer || "",
          thumbnail: f.thumbnail || f.poster_url || "",
          posterUrl: f.poster_url || f.thumbnail || "",
          backdropUrl: f.backdrop_url || f.poster_url || "",
          format: f.format || "2D Digital",
          language: f.language || "",
          subtitles: f.subtitles || "",
          description: f.description || "",
          status: f.status || "Đang chiếu",
        };
      });
      breakdown.films = db.films.length;
    }
    if (combofoodsRaw.length > 0 || automatic) {
      db.combofoods = combofoodsRaw.map((cb) => ({
        id: cb.id,
        name: cb.name,
        image: cb.image || "",
        price: Number(cb.price || 0),
        description: cb.description || "",
        status: cb.status || "active",
      }));
      breakdown.combofoods = db.combofoods.length;
    }
    if (promotionsRaw.length > 0 || automatic) {
      db.promotions = promotionsRaw.map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title || p.code,
        description: p.description || "",
        discountPercent: Number(p.discount_percent || 0),
        maxDiscount: Number(p.max_discount || 0),
        startDate: p.start_date || "",
        endDate: p.end_date || "",
        usageLimit: Number(p.usage_limit || 100),
        usedCount: Number(p.used_count || 0),
        status: p.status || "Đang hoạt động",
        category: p.category || "Vé xem phim",
        filmTitle: p.film_title || "Tất cả phim",
        bannerUrl: p.banner_url || "",
      }));
      breakdown.promotions = db.promotions.length;
    }
    if (showtimesRaw.length > 0 || automatic) {
      db.showtimes = showtimesRaw.map((s) => ({
        id: s.id,
        filmId: s.film_id,
        cinemaId: s.cinema_id,
        roomId: s.room_id,
        date: s.date || (typeof s.start_time === "string" && s.start_time.includes("T") ? s.start_time.slice(0, 10) : getTodayStr(0)),
        startTime:
          typeof s.start_time === "string" && s.start_time.includes("T")
            ? s.start_time.slice(11, 16)
            : s.start_time || "19:00",
        basePrice: Number(s.base_price || 85000),
        totalSeats: Number(s.total_seats || 96),
        seatTypes: s.seat_types || {},
        seatsBooked: Array.isArray(s.seats_booked) ? s.seats_booked : Array.isArray(s.seats) ? s.seats : [],
        status: s.status || "Đang hoạt động",
      }));
      breakdown.showtimes = db.showtimes.length;
    }
    if (commentsRaw.length > 0 || automatic) {
      db.comments = commentsRaw.map((cm) => ({
        id: cm.id,
        userId: cm.user_id,
        userName: cm.user_name || "Khán giả",
        avatar: cm.avatar || "",
        filmId: cm.film_id,
        filmTitle: cm.film_title || "",
        rate: Number(cm.rate || 5),
        content: cm.content || "",
        verifiedWatch: Boolean(cm.verified_watch),
        report: Boolean(cm.report),
        reportedBy: cm.reported_by || null,
        reportReason: cm.report_reason || null,
        createdAt: cm.created_at || new Date().toISOString(),
      }));
      breakdown.comments = db.comments.length;
    }
    if (ordersRaw.length > 0 || automatic) {
      db.orders = ordersRaw.map((o) => ({
        id: o.id,
        ticketCode: o.ticket_code,
        userId: o.user_id,
        userName: o.user_name || "",
        phone: o.phone || "",
        email: o.email || "",
        filmId: o.film_id || "",
        filmTitle: o.film_title || "",
        posterUrl: o.poster_url || "",
        cinemaId: o.cinema_id || "",
        cinemaName: o.cinema_name || "",
        roomName: o.room_name || "",
        city: o.city || "",
        showtimeId: o.showtime_id || "",
        showtimeDate: o.showtime_date || "",
        showtimeTime: o.showtime_time || "",
        seats: Array.isArray(o.seats) ? o.seats : [],
        comboFoods: Array.isArray(o.combo_foods) ? o.combo_foods : [],
        seatSubtotal: Number(o.seat_subtotal || 0),
        comboSubtotal: Number(o.combo_subtotal || 0),
        promotionCode: o.promotion_code || null,
        discountAmount: Number(o.discount_amount || 0),
        totalAmount: Number(o.total_amount || 0),
        ticketQrUrl: o.ticket_qr_url || "",
        paymentMethod: o.payment_method || "PayOS",
        paymentStatus: o.payment_status || "paid",
        orderStatus: o.order_status || "confirmed",
        approvedBy: o.approved_by || null,
        approvedAt: o.approved_at || null,
        checkedInBy: o.checked_in_by || null,
        checkedInAt: o.checked_in_at || null,
        cancelledBy: o.cancelled_by || null,
        cancelledAt: o.cancelled_at || null,
        watchedAt: o.watched_at || null,
        redeemedAt: o.redeemed_at || null,
        createdAt: o.created_at || new Date().toISOString(),
      }));
      breakdown.orders = db.orders.length;
    }

    for (const table of SYNC_TABLES) {
      const tableChanges = concurrentChanges[table];
      if (!tableChanges) continue;
      const currentRows = new Map((getDb()[table] || []).map((row) => [String(row.id), row]));
      const mergedRows = new Map((db[table] || []).map((row) => [String(row.id), row]));
      for (const id of tableChanges.deleteIds) mergedRows.delete(id);
      for (const id of tableChanges.upsertIds) {
        if (currentRows.has(id)) mergedRows.set(id, currentRows.get(id));
      }
      db[table] = [...mergedRows.values()];
    }

    if (automatic) localStorage.setItem(STORAGE_KEY_REMOTE_SYNCED, "true");
    saveDb(db, { sync: false });
    if (hasDbChanges(concurrentChanges)) {
      mergePendingChanges(concurrentChanges);
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(() => {
        autoSyncTimer = null;
        void flushAutoSync();
      }, 600);
    }
    const totalCount = Object.values(breakdown).reduce((sum, n) => sum + Number(n || 0), 0);
    return { ok: true, count: totalCount, breakdown };
  },

  resetToInitialData() {
    requireAdminRole("đặt lại dữ liệu gốc hệ thống");
    const initial = {
      cities: INITIAL_CITIES,
      categories: INITIAL_CATEGORIES,
      cinemas: INITIAL_CINEMAS,
      rooms: INITIAL_ROOMS,
      films: INITIAL_FILMS,
      users: INITIAL_USERS,
      combofoods: INITIAL_COMBOFOODS,
      promotions: INITIAL_PROMOTIONS,
      banners: INITIAL_BANNERS,
      showtimes: INITIAL_SHOWTIMES,
      comments: INITIAL_COMMENTS,
      orders: INITIAL_ORDERS,
    };
    saveDb(initial);
    return initial;
  },
};
