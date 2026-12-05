import React, { useState, useRef } from "react";
import { authService } from "../lib/supabaseClient.js";

export default function Register({ go, goBack, onLogin }) {
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  function validateInputs() {
    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();

    // TC_REG_01: bỏ trống toàn bộ
    if (!fullName && !email && !form.password && !form.confirm) {
      setError("Vui lòng nhập đầy đủ các trường bắt buộc");
      return false;
    }

    // Họ tên (TC_REG_01, TC_REG_02)
    if (!fullName) {
      setError("Vui lòng nhập họ và tên");
      return false;
    }
    if (fullName.length > 100) {
      setError("Họ tên vượt quá độ dài cho phép (tối đa 100 ký tự)");
      return false;
    }

    // Email (TC_REG_05, TC_REG_04)
    if (!email) {
      setError("Vui lòng nhập email");
      return false;
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Email không hợp lệ");
      return false;
    }

    // Số điện thoại (TC_REG_08, TC_REG_09)
    if (phone && !/^0\d{9}$/.test(phone)) {
      setError("Số điện thoại không hợp lệ");
      return false;
    }

    // Mật khẩu (TC_REG_06, TC_REG_07)
    if (!form.password) {
      setError("Vui lòng nhập mật khẩu");
      return false;
    }
    if (form.password.length < 8) {
      setError("Mật khẩu chưa đủ độ dài tối thiểu theo SRS (tối thiểu 8 ký tự)");
      return false;
    }
    if (form.password.length > 128) {
      setError("Mật khẩu vượt quá độ dài cho phép (tối đa 128 ký tự)");
      return false;
    }
    if (!form.confirm) {
      setError("Vui lòng nhập xác nhận mật khẩu");
      return false;
    }
    if (form.password !== form.confirm) {
      setError("Mật khẩu xác nhận không khớp");
      return false;
    }

    return true;
  }

  async function submitForm(e) {
    e.preventDefault();
    if (submittingRef.current || isSubmitting || !validateInputs()) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await authService.signUp({
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        password: form.password,
      });
      if (result.needsEmailConfirmation) {
        setNotice("Tài khoản đã được tạo. Hãy xác nhận email để hoàn tất đăng ký.");
      } else {
        if (onLogin) onLogin(result.user);
        go("home");
      }
    } catch (err) {
      console.error("Supabase sign-up failed.", err);
      setError("Không thể tạo tài khoản. Nếu email đã đăng ký, hãy đăng nhập hoặc đặt lại mật khẩu.");
    } finally {
      submittingRef.current = false;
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
            onClick={() => (typeof goBack === "function" ? goBack() : go("home"))}
            style={{ padding: "4px 8px", fontSize: 13, color: "var(--ink-600)", display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            ← Quay lại trang chủ
          </button>
        </div>

        <div className="auth-logo">
          <div className="brand-mark">🎬</div>
          <h2>Tạo tài khoản Movix</h2>
          <p>Đăng ký để tích điểm thành viên và nhận ưu đãi độc quyền</p>
        </div>

        <form onSubmit={submitForm} noValidate>
            <div className="form-group">
              <label>Họ và tên *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => {
                  setForm({ ...form, fullName: e.target.value });
                  setError("");
                }}
                placeholder="vd: Nguyễn Văn A"
              />
            </div>
            <div className="form-group">
              <label>Email *</label>
              <input
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => {
                  setForm({ ...form, email: e.target.value });
                  setError("");
                }}
                placeholder="you@email.com"
              />
            </div>
            <div className="form-group">
              <label>Số điện thoại</label>
              <input
                value={form.phone}
                onChange={(e) => {
                  setForm({ ...form, phone: e.target.value });
                  setError("");
                }}
                placeholder="0912345678"
              />
            </div>
            <div className="form-group">
              <label>Mật khẩu *</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={form.password}
                onChange={(e) => {
                  setForm({ ...form, password: e.target.value });
                  setError("");
                }}
                placeholder="Tối thiểu 8 ký tự (Abc@12345)"
              />
            </div>
            <div className="form-group">
              <label>Xác nhận mật khẩu *</label>
              <input
                type="password"
                autoComplete="new-password"
                required
                value={form.confirm}
                onChange={(e) => {
                  setForm({ ...form, confirm: e.target.value });
                  setError("");
                }}
                placeholder="Nhập lại mật khẩu"
              />
            </div>
            {error && <div className="form-error" role="alert" style={{ marginBottom: 12, padding: "8px 12px", background: "#fef2f2", color: "#b91c1c", borderRadius: 6, fontSize: 13 }}>{error}</div>}
            {notice && <div role="status" style={{ marginBottom: 12, padding: "8px 12px", background: "#f0fdf4", color: "#15803d", borderRadius: 6, fontSize: 13 }}>{notice}</div>}
            
            <button
              className="btn btn-primary btn-block"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Đang xử lý..." : "Đăng ký"}
            </button>
        </form>

        <div className="form-foot">
          Đã có tài khoản? <button onClick={() => go("login")}>Đăng nhập</button>
        </div>
      </div>
    </div>
  );
}