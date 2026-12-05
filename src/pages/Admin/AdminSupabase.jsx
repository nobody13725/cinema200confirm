import React, { useState, useEffect } from "react";
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  getSupabaseSyncStatus,
  subscribeSupabaseSyncStatus,
  dbService,
} from "../../lib/supabaseClient.js";

const TABLE_LABELS = {
  cities: "Thành phố",
  categories: "Thể loại",
  users: "Người dùng",
  cinemas: "Cụm rạp",
  rooms: "Phòng chiếu",
  films: "Phim",
  combofoods: "Combo bắp nước",
  promotions: "Khuyến mãi",
  showtimes: "Suất chiếu",
  comments: "Đánh giá",
  orders: "Đơn đặt vé",
};

export default function AdminSupabase() {
  const [config, setConfig] = useState({ url: "", anonKey: "" });
  const [testResult, setTestResult] = useState(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [remoteSyncStatus, setRemoteSyncStatus] = useState(getSupabaseSyncStatus);
  const [copiedKind, setCopiedKind] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setConfig(getSupabaseConfig());
    return subscribeSupabaseSyncStatus(setRemoteSyncStatus);
  }, []);

  const handleSave = (e) => {
    e.preventDefault();
    saveSupabaseConfig(config.url, config.anonKey);
    setTestResult({
      ok: true,
      message: "Đã lưu cấu hình Supabase vào trình duyệt. Bấm Kiểm tra kết nối hoặc Đẩy 11 bảng ngay.",
    });
  };

  const handleTestConnection = async () => {
    saveSupabaseConfig(config.url, config.anonKey);
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await dbService.testRemoteConnection();
      if (res.ok) {
        setTestResult({
          ok: true,
          message: "Kết nối thành công tới Supabase Cloud! Đã sẵn sàng đồng bộ toàn bộ 11 bảng.",
        });
      } else {
        setTestResult({ ok: false, message: `Kết nối thất bại: ${res.error}` });
      }
    } catch (e) {
      setTestResult({ ok: false, message: `Lỗi: ${e.message}` });
    } finally {
      setIsTesting(false);
    }
  };

  const handlePushAll = async () => {
    saveSupabaseConfig(config.url, config.anonKey);
    setIsSyncing(true);
    setSyncResult({ ok: true, message: "Đang đẩy toàn bộ 11 bảng dữ liệu Movix lên Supabase..." });
    try {
      const res = await dbService.pushSeedToRemote();
      setSyncResult({
        ok: true,
        message: `Đẩy thành công ${res.count} bản ghi lên 11 bảng Supabase!`,
        breakdown: res.breakdown,
      });
    } catch (e) {
      setSyncResult({
        ok: false,
        message: `${e.message}. Hãy sao chép và chạy file /supabase_schema.sql mới trong Supabase SQL Editor rồi thử lại.`,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullAll = async () => {
    saveSupabaseConfig(config.url, config.anonKey);
    setIsSyncing(true);
    setSyncResult({ ok: true, message: "Đang tải dữ liệu 11 bảng từ Supabase về ứng dụng..." });
    try {
      const res = await dbService.pullFromRemote();
      setSyncResult({
        ok: true,
        message: `Tải về thành công ${res.count} bản ghi từ Supabase Cloud!`,
        breakdown: res.breakdown,
      });
    } catch (e) {
      setSyncResult({ ok: false, message: `Lỗi khi tải dữ liệu: ${e.message}` });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCopySqlFile = async (kind) => {
    try {
      const res = await fetch(`/api/supabase/sql/${kind}`);
      const data = await res.json();
      if (!res.ok || !data?.sql) {
        throw new Error(data?.error || "Không đọc được file SQL");
      }
      await navigator.clipboard.writeText(data.sql);
      setCopiedKind(kind);
      setTimeout(() => setCopiedKind(""), 2500);
    } catch (e) {
      setSyncResult({ ok: false, message: `Không thể copy ${kind}: ${e.message}` });
    }
  };

  const sqlSchemaSnippet = `-- 11 BẢNG CHUẨN ĐÃ NÂNG CẤP (/supabase_schema.sql & /supabase_seed.sql)
-- 1. users (id, username, full_name, email, role, status, point, tier)
-- 2. categories (id, title) · 7 thể loại
-- 3. cities (id, name) · 5 thành phố
-- 4. cinemas (id, name, address, hotline, amenities, status, avatar, banner, city_id) · 10 rạp
-- 5. rooms (id, cinema_id, name, seat_layout) · 15 phòng chiếu
-- 6. films (id, title, other_titles, category_ids, genre, poster_url, backdrop_url, format, status) · 18 phim
-- 7. showtimes (id, film_id, cinema_id, room_id, date, start_time, base_price, total_seats, seats_booked, status)
-- 8. comments (id, user_id, user_name, avatar, film_id, film_title, rate, content, report) · 14 đánh giá
-- 9. promotions (id, code, title, description, discount_percent, max_discount, category, banner_url) · 7 mã
-- 10. combofoods (id, name, image, price, description, status) · 8 combo
-- 11. orders (id, ticket_code, user_id, film_id, cinema_name, showtime_date, showtime_time, seats, total_amount, order_status)`;

  return (
    <div className="admin-page">
      <div className="admin-header-row">
        <div>
          <h2>Quản Lý Cơ Sở Dữ Liệu & Supabase</h2>
          <p className="admin-subtitle">
            Cấu hình Supabase (hỗ trợ cả khóa Publishable mới <code>sb_publishable_...</code> và Anon Key), chạy SQL nâng cấp 11 bảng và đồng bộ hai chiều.
          </p>
          <p className="admin-subtitle" role="status" aria-live="polite">
            Đồng bộ:{" "}
            {remoteSyncStatus.state === "connected"
              ? "Đã kết nối Realtime"
              : remoteSyncStatus.state === "syncing"
                ? "Đang đồng bộ..."
                : remoteSyncStatus.state === "connecting"
                  ? "Đang kết nối Supabase..."
                  : remoteSyncStatus.state === "error"
                    ? `Lỗi: ${remoteSyncStatus.error}`
                    : "Chưa bật (kiểm tra cấu hình Supabase)"}
          </p>
        </div>
      </div>

      <div
        className="admin-grid-2col"
        style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 24, marginTop: 20 }}
      >
        <div className="admin-card">
          <h3 style={{ fontSize: 16, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
            <span>⚡</span> Cấu hình Supabase API
          </h3>
          <form onSubmit={handleSave}>
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
                Supabase Project URL
              </label>
              <input
                className="input-control"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: "1px solid var(--ink-100)",
                  borderRadius: 8,
                  fontSize: 14,
                }}
                placeholder="https://xxxxxxxxxxxx.supabase.co"
                value={config.url}
                onChange={(e) => setConfig({ ...config, url: e.target.value })}
              />
              <span style={{ fontSize: 12, color: "var(--ink-500)", marginTop: 4, display: "block" }}>
                Lấy từ: Supabase Dashboard &gt; Project Settings &gt; Data API (hoặc API) &gt; Project URL
              </span>
            </div>

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
                Supabase Publishable / Anon Key
              </label>
              <textarea
                rows={3}
                className="input-control"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: "1px solid var(--ink-100)",
                  borderRadius: 8,
                  fontSize: 13,
                  fontFamily: "monospace",
                }}
                placeholder="sb_publishable_... hoặc eyJhbGciOi..."
                value={config.anonKey}
                onChange={(e) => setConfig({ ...config, anonKey: e.target.value })}
              />
              <span style={{ fontSize: 12, color: "var(--ink-500)", marginTop: 4, display: "block" }}>
                Dán khóa công khai (<code>sb_publishable_...</code> hoặc <code>anon</code>). Không bao giờ dán mật khẩu DB hay khóa <code>service_role</code> lên trình duyệt.
              </span>
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-primary btn-sm">
                💾 Lưu cấu hình
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleTestConnection}
                disabled={isTesting || isSyncing}
              >
                {isTesting ? "Đang kiểm tra..." : "🔌 Kiểm tra kết nối"}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePushAll}
                disabled={isSyncing}
              >
                🚀 Đẩy toàn bộ 11 bảng lên Supabase
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePullAll}
                disabled={isSyncing}
              >
                ⬇️ Tải 11 bảng từ Supabase
              </button>
            </div>
          </form>

          {testResult && (
            <div
              style={{
                marginTop: 16,
                padding: "12px 16px",
                borderRadius: 8,
                fontSize: 13.5,
                background: testResult.ok ? "var(--green-100)" : "var(--red-100)",
                color: testResult.ok ? "#197a55" : "#b3232a",
                border: `1px solid ${testResult.ok ? "#a3e9cb" : "#f8b4b7"}`,
              }}
            >
              {testResult.message}
            </div>
          )}

          {syncResult && (
            <div
              style={{
                marginTop: 12,
                padding: "12px 14px",
                borderRadius: 8,
                fontSize: 13,
                background: syncResult.ok ? "var(--brand-50)" : "var(--red-100)",
                color: syncResult.ok ? "var(--brand-700)" : "#b3232a",
                border: `1px solid ${syncResult.ok ? "#c7d2fe" : "#f8b4b7"}`,
              }}
            >
              <div style={{ fontWeight: 600 }}>{syncResult.message}</div>
              {syncResult.breakdown && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {Object.entries(syncResult.breakdown).map(([tbl, count]) => (
                    <span
                      key={tbl}
                      style={{
                        fontSize: 11.5,
                        padding: "2px 8px",
                        borderRadius: 6,
                        background: "#ffffff",
                        border: "1px solid #cbd5e1",
                        color: "#334155",
                      }}
                    >
                      {TABLE_LABELS[tbl] || tbl}: {count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--ink-100)" }}>
            <h4 style={{ fontSize: 14, marginBottom: 8 }}>💡 Lưu ý bảo mật & đồng bộ:</h4>
            <p style={{ fontSize: 13, color: "var(--ink-500)", lineHeight: 1.6 }}>
              Bước 1: Chạy <code>supabase_schema.sql</code> trong Supabase SQL Editor để tạo/nâng cấp đủ cột cho 11 bảng. Bước 2: Chạy <code>supabase_seed.sql</code> hoặc nhập Project URL + Publishable Key bên trên và bấm <strong>Đẩy toàn bộ 11 bảng lên Supabase</strong>.
            </p>
          </div>
        </div>

        <div className="admin-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ fontSize: 16 }}>📜 File SQL Schema & Seed</h3>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => handleCopySqlFile("schema")}
              >
                {copiedKind === "schema" ? "✓ Đã copy Schema" : "📋 Copy Schema SQL"}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => handleCopySqlFile("seed")}
              >
                {copiedKind === "seed" ? "✓ Đã copy Seed" : "📋 Copy Seed SQL"}
              </button>
            </div>
          </div>

          <p style={{ fontSize: 13, color: "var(--ink-500)", marginBottom: 12 }}>
            Bấm nút copy phía trên để lấy toàn bộ mã SQL chuẩn 11 bảng (18 phim, 10 rạp, 15 phòng, suất chiếu động, 14 đánh giá, 16 đơn vé) và dán trực tiếp vào <strong>Supabase SQL Editor</strong>:
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
            <div style={{ padding: 12, background: "var(--ink-50)", borderRadius: 8, border: "1px solid var(--ink-100)" }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--brand-600)" }}>📁 /supabase_schema.sql</div>
              <div style={{ fontSize: 12.5, color: "var(--ink-500)", marginTop: 2 }}>
                Tạo mới hoặc nâng cấp (ALTER TABLE) 11 bảng đầy đủ cột & khóa ngoại, bật quyền truy cập REST API.
              </div>
            </div>
            <div style={{ padding: 12, background: "var(--ink-50)", borderRadius: 8, border: "1px solid var(--ink-100)" }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--green-500)" }}>📁 /supabase_seed.sql</div>
              <div style={{ fontSize: 12.5, color: "var(--ink-500)", marginTop: 2 }}>
                Nạp toàn bộ 11 bảng (UPSERT không trùng lỗi) khớp hoàn toàn với dữ liệu Movix trên web.
              </div>
            </div>
          </div>

          <pre
            style={{
              background: "#1e1e2e",
              color: "#cdd6f4",
              padding: 14,
              borderRadius: 8,
              fontSize: 12,
              overflowX: "auto",
              maxHeight: 240,
              lineHeight: 1.5,
            }}
          >
            {sqlSchemaSnippet}
          </pre>

          <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const data = dbService.exportDataJSON();
                const blob = new Blob([data], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `movix_data_export_${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              📥 Xuất dữ liệu (JSON)
            </button>
            {!confirmReset ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmReset(true)}
              >
                🔄 Khôi phục dữ liệu gốc
              </button>
            ) : (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: "#dc2626", color: "#fff" }}
                  onClick={() => {
                    dbService.resetDefaultData();
                    setConfirmReset(false);
                    setSyncResult({ ok: true, message: "Đã khôi phục dữ liệu gốc ban đầu trên trình duyệt!" });
                  }}
                >
                  Xác nhận khôi phục
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmReset(false)}
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
