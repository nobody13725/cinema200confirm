import React, { useState } from "react";
import { authService } from "../lib/supabaseClient.js";

export default function Login({ go, goBack, onLogin, params }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();
    if (!email || !form.password) return setError("Vui lòng nhập email và mật khẩu");
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return setError("Email không hợp lệ");
    }

    setIsSubmitting(true);
    setError("");
    try {
      const user = await authService.signIn(email, form.password);
      onLogin(user);
      if (authService.isStaffOrAdmin(user)) {
        go("admin");
      } else {
        const target = params?.redirect === "admin" ? "profile" : params?.redirect || "home";
        go(target, params?.redirectParams || {});
      }
    } catch (signInError) {
      console.error("Supabase sign-in failed.", signInError);
      setError("Email hoặc mật khẩu không chính xác");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card" style={{ maxWidth: 440 }}>
        <div style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => (typeof goBack === "function" ? goBack() : go("home"))}
            style={{ padding: "4px 8px", fontSize: 13, color: "var(--ink-600)", display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            ← Quay lại trang chủ
          </button>
        </div>

        <div className="auth-logo">
          <div className="brand-mark">🎬</div>
          <h2>Đăng nhập Movix</h2>
          <p>Đăng nhập để đặt vé nhanh, tích điểm thành viên &amp; xem lịch sử vé</p>
        </div>

        <form onSubmit={submit}>
          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@email.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Mật khẩu</label>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu..."
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          {error && <div className="form-error" style={{ marginBottom: 12, padding: "8px 12px", background: "#fef2f2", color: "#b91c1c", borderRadius: 6, fontSize: 13 }}>{error}</div>}
          <div style={{ textAlign: "right", marginBottom: 16 }}>
            <button
              type="button"
              style={{ fontSize: 13, color: "var(--brand-600)", fontWeight: 600 }}
              onClick={() => go("forgotPassword")}
            >
              Quên mật khẩu?
            </button>
          </div>
          <button className="btn btn-primary btn-block" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <div className="form-foot">
          Chưa có tài khoản? <button onClick={() => go("register")}>Đăng ký ngay</button>
        </div>
      </div>
    </div>
  );
}