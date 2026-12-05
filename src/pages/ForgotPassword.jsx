import React, { useState } from "react";
import { authService } from "../lib/supabaseClient.js";

export default function ForgotPassword({ go, recovery = false }) {
  const [stage, setStage] = useState(recovery ? 2 : 1);
  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState({ next: "", confirm: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function step1(e) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return setError("Email không hợp lệ");
    setError("");
    setIsSubmitting(true);
    try {
      await authService.requestPasswordReset(cleanEmail);
      setNotice("Nếu email này đã đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu.");
    } catch (requestError) {
      console.error("Supabase password reset request failed.", requestError);
      setError(requestError?.message || "Không thể gửi liên kết đặt lại mật khẩu.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function step2(e) {
    e.preventDefault();
    if (pwd.next.length < 8) return setError("Mật khẩu cần tối thiểu 8 ký tự");
    if (pwd.next !== pwd.confirm) return setError("Mật khẩu xác nhận không khớp");
    setError("");
    setIsSubmitting(true);
    try {
      await authService.updatePassword(pwd.next);
      await authService.logout();
      go("login");
    } catch (updateError) {
      console.error("Supabase password update failed.", updateError);
      setError(updateError?.message || "Không thể cập nhật mật khẩu.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => go("login")}
            style={{ padding: "4px 8px", fontSize: 13, color: "var(--ink-600)", display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            ← Quay lại đăng nhập
          </button>
        </div>

        <div className="auth-logo">
          <div className="brand-mark">🎬</div>
          <h2>Movix</h2>
          <p>Phim gì cũng có, đặt vé liền ngay</p>
        </div>

        <h3 style={{ textAlign: "center", marginBottom: 4, fontSize: 17 }}>Quên mật khẩu?</h3>
        <p style={{ textAlign: "center", color: "var(--ink-500)", fontSize: 13.5, marginBottom: 20 }}>
          {stage === 1 ? "Nhập email để nhận liên kết đặt lại mật khẩu" : "Đặt mật khẩu mới cho tài khoản của bạn"}
        </p>

        {stage === 1 && (
          <form onSubmit={step1}>
            <div className="form-group">
              <label>Email</label>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
            </div>
            {error && <div className="form-error">{error}</div>}
            {notice && <div role="status" style={{ marginBottom: 12, color: "var(--green-700)" }}>{notice}</div>}
            <button className="btn btn-primary btn-block" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Đang gửi..." : "Gửi liên kết đặt lại"}
            </button>
          </form>
        )}
        {stage === 2 && (
          <form onSubmit={step2}>
            <div className="form-group">
              <label>Mật khẩu mới</label>
              <input type="password" autoComplete="new-password" value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} placeholder="Tối thiểu 8 ký tự" />
            </div>
            <div className="form-group">
              <label>Xác nhận mật khẩu mới</label>
              <input type="password" autoComplete="new-password" value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} placeholder="Nhập lại mật khẩu mới" />
            </div>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-block" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Đang cập nhật..." : "Đặt lại mật khẩu"}
            </button>
          </form>
        )}

        <div className="form-foot" style={{ display: "flex", justifyContent: "center", gap: 16 }}>
          <button onClick={() => go("login")}>← Quay lại đăng nhập</button>
          <span>·</span>
          <button onClick={() => go("home")}>Về trang chủ</button>
        </div>
      </div>
    </div>
  );
}
