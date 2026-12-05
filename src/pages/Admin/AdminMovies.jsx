import React, { useState, useEffect, useRef } from "react";
import { dbService, subscribeDb } from "../../lib/supabaseClient.js";
import { FALLBACK_POSTER, handleImageError } from "../../utils/imageFallback.js";

const DEFAULT_POSTER =
  "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=600&q=80";
const DEFAULT_BACKDROP =
  "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=1200&q=80";

function normalizeDateInput(val) {
  if (!val) return "";
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return "";
}

function isValidYmdDate(ymd) {
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function resolveFilmGenreText(film, categories = []) {
  if (!film) return "";
  if (Array.isArray(film.genre) && film.genre.length > 0) {
    return film.genre.join(", ");
  }
  if (typeof film.genre === "string" && film.genre.trim()) {
    return film.genre.trim();
  }
  if (Array.isArray(film.categoryIds) && film.categoryIds.length > 0) {
    const names = film.categoryIds
      .map((cid) => categories.find((c) => c.id === cid)?.title)
      .filter(Boolean);
    if (names.length > 0) return names.join(", ");
  }
  return "";
}

function deriveCategoryIds(genreStr, categories = []) {
  const low = String(genreStr || "").toLowerCase();
  const matched = [];
  for (const cat of categories) {
    const titleLow = (cat.title || "").toLowerCase();
    const tokens = titleLow.split("&").map((t) => t.trim()).filter(Boolean);
    if (titleLow && (low.includes(titleLow) || tokens.some((t) => low.includes(t)))) {
      matched.push(cat.id);
    }
  }
  return matched;
}

export default function AdminMovies() {
  const [films, setFilms] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingFilm, setEditingFilm] = useState(null);
  const [viewFilm, setViewFilm] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const modalBodyRef = useRef(null);

  const [formData, setFormData] = useState({
    title: "",
    genre: "",
    releaseDate: "",
    duration: 120,
    rating: 8.5,
    ageRating: "T13",
    format: "2D, 3D",
    status: "Đang chiếu",
    description: "",
    trailer: "",
    thumbnail: DEFAULT_POSTER,
    posterUrl: DEFAULT_POSTER,
    backdropUrl: DEFAULT_BACKDROP,
    actors: "",
    directors: "",
  });

  const loadData = () => {
    setFilms(dbService.getFilms());
    setCategories(dbService.getCategories());
  };

  useEffect(() => {
    loadData();
    return subscribeDb(loadData);
  }, []);

  const showErrorInModal = (msg) => {
    setFormError(msg);
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: modalBodyRef.current.scrollHeight, behavior: "smooth" });
    }
  };

  const handleOpenAdd = () => {
    setEditingFilm(null);
    setFormError("");
    setErrorBanner("");
    setNotice("");
    setFormData({
      title: "",
      genre: "",
      releaseDate: new Date().toISOString().slice(0, 10),
      duration: 120,
      rating: 8.5,
      ageRating: "T13",
      format: "2D, 3D",
      status: "Đang chiếu",
      description: "",
      trailer: "",
      thumbnail: DEFAULT_POSTER,
      posterUrl: DEFAULT_POSTER,
      backdropUrl: DEFAULT_BACKDROP,
      actors: "",
      directors: "",
    });
    setShowModal(true);
  };

  const handleOpenEdit = (film) => {
    setEditingFilm(film);
    setFormError("");
    setErrorBanner("");
    setNotice("");
    const currentPoster = film.posterUrl || film.thumbnail || DEFAULT_POSTER;
    setFormData({
      title: film.title || "",
      genre: resolveFilmGenreText(film, categories),
      releaseDate: normalizeDateInput(film.releaseDate) || new Date().toISOString().slice(0, 10),
      duration: film.duration ?? 120,
      rating: film.rating ?? 8.0,
      ageRating: film.ageRating || "T13",
      format: film.format || "2D, 3D",
      status: film.status || "Đang chiếu",
      description: film.description || "",
      trailer: film.trailer || "",
      thumbnail: currentPoster,
      posterUrl: currentPoster,
      backdropUrl: film.backdropUrl || "",
      actors: Array.isArray(film.actors) ? film.actors.join(", ") : film.actors || "",
      directors: Array.isArray(film.directors) ? film.directors.join(", ") : film.directors || "",
    });
    setShowModal(true);
  };

  const toggleGenreTag = (catTitle) => {
    const currentParts = String(formData.genre || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = currentParts.some((p) => p.toLowerCase() === catTitle.toLowerCase());
    const nextParts = exists
      ? currentParts.filter((p) => p.toLowerCase() !== catTitle.toLowerCase())
      : [...currentParts, catTitle];
    setFormData({ ...formData, genre: nextParts.join(", ") });
  };

  const handleRequestDelete = (film) => {
    setErrorBanner("");
    setNotice("");
    const hasShowtimes = (dbService.getShowtimes() || []).some((st) => st.filmId === film.id);
    if (hasShowtimes) {
      setErrorBanner(
        `Không thể xóa phim "${film.title}" vì phim đang có suất chiếu. Vui lòng xóa các suất chiếu trước.`
      );
      return;
    }
    setDeleteTarget(film);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    try {
      dbService.deleteFilm(deleteTarget.id);
      setNotice(`Đã xóa phim "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setErrorBanner(err?.message || "Không thể xóa phim.");
      setDeleteTarget(null);
    }
  };

  const handleConfirmReset = () => {
    try {
      dbService.resetToInitialData();
      setConfirmResetOpen(false);
      setErrorBanner("");
      setNotice("Đã khôi phục toàn bộ CSDL mẫu (18 phim) thành công.");
    } catch (err) {
      setConfirmResetOpen(false);
      setErrorBanner(err?.message || "Không thể khôi phục dữ liệu mẫu.");
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    const title = formData.title.trim();
    const genre = String(formData.genre || "").trim();
    const poster = formData.posterUrl?.trim() || formData.thumbnail?.trim() || "";
    const durationRaw = String(formData.duration ?? "").trim();
    const duration = Number(durationRaw);
    const ratingRaw = String(formData.rating ?? "").trim();
    const ratingNum = ratingRaw === "" ? 8.0 : Number(ratingRaw);

    if (!title && !genre && !durationRaw && !formData.releaseDate && !poster) {
      return showErrorInModal("Vui lòng nhập các trường bắt buộc");
    }

    if (!title) return showErrorInModal("Vui lòng nhập Tên phim");
    if (title.length > 255) return showErrorInModal("Tên phim không được vượt quá 255 ký tự");

    const duplicated = films.some(
      (f) => f.id !== editingFilm?.id && (f.title || "").trim().toLowerCase() === title.toLowerCase()
    );
    if (duplicated) return showErrorInModal("Tên phim đã tồn tại");

    if (!genre) return showErrorInModal("Vui lòng nhập hoặc chọn ít nhất 1 Thể loại");

    if (!durationRaw) return showErrorInModal("Vui lòng nhập Thời lượng");
    if (isNaN(duration)) return showErrorInModal("Thời lượng phải là số");
    if (duration <= 0) return showErrorInModal("Thời lượng phải lớn hơn 0");
    if (!Number.isInteger(duration)) return showErrorInModal("Thời lượng phải là số nguyên (phút)");

    if (ratingRaw !== "" && (isNaN(ratingNum) || ratingNum < 0 || ratingNum > 10)) {
      return showErrorInModal("Điểm đánh giá phải từ 0 đến 10");
    }

    if (!formData.releaseDate) return showErrorInModal("Vui lòng nhập Ngày khởi chiếu");
    if (!isValidYmdDate(formData.releaseDate)) {
      return showErrorInModal("Ngày khởi chiếu không hợp lệ");
    }

    if (!formData.ageRating) return showErrorInModal("Vui lòng chọn Độ tuổi");

    if (!poster) return showErrorInModal("Vui lòng nhập Poster");
    if (!/^(https?:\/\/|data:image\/)/i.test(poster)) {
      return showErrorInModal("Poster chỉ chấp nhận đường dẫn ảnh hợp lệ (http/https hoặc data:image)");
    }
    if (poster.startsWith("data:image") && poster.length * 0.75 > 5 * 1024 * 1024) {
      return showErrorInModal("Poster vượt quá dung lượng cho phép (tối đa 5 MB)");
    }

    const derivedCategoryIds = deriveCategoryIds(genre, categories);
    const categoryIds =
      derivedCategoryIds.length > 0
        ? derivedCategoryIds
        : Array.isArray(editingFilm?.categoryIds)
        ? editingFilm.categoryIds
        : [];

    setFormError("");
    const payload = {
      ...formData,
      title,
      genre,
      categoryIds,
      posterUrl: poster,
      thumbnail: poster,
      backdropUrl: formData.backdropUrl?.trim() || "",
      trailer: formData.trailer?.trim() || "",
      duration,
      rating: Number(ratingNum.toFixed(1)),
      actors:
        typeof formData.actors === "string"
          ? formData.actors.split(",").map((s) => s.trim()).filter(Boolean)
          : formData.actors || [],
      directors:
        typeof formData.directors === "string"
          ? formData.directors.split(",").map((s) => s.trim()).filter(Boolean)
          : formData.directors || [],
    };

    try {
      if (editingFilm) {
        dbService.updateFilm(editingFilm.id, payload);
        setNotice(`Đã cập nhật thông tin phim "${title}".`);
      } else {
        dbService.addFilm(payload);
        setNotice(`Đã thêm phim mới "${title}" thành công.`);
      }
      setShowModal(false);
    } catch (err) {
      showErrorInModal(err?.message || "Không thể lưu thông tin phim.");
    }
  };

  const keyword = search.trim().toLowerCase();
  const filteredFilms = films.filter((f) => {
    if (!keyword) return true;
    const genreLabel = resolveFilmGenreText(f, categories).toLowerCase();
    return (
      f.title?.toLowerCase().includes(keyword) ||
      f.status?.toLowerCase().includes(keyword) ||
      genreLabel.includes(keyword)
    );
  });

  const activeGenreParts = String(formData.genre || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return (
    <div className="admin-page">
      {/* Header UC12 */}
      <div className="admin-header-row">
        <div>
          <h2>Quản lý phim</h2>
          <p className="admin-subtitle">Danh sách {films.length} phim hiện tại trong hệ thống (UC12)</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirmResetOpen(true)}
            title="Khôi phục toàn bộ CSDL mẫu"
          >
            🔄 Khôi phục CSDL mẫu
          </button>
          <input
            type="text"
            className="input-control"
            placeholder="🔍 Tìm tên phim, thể loại..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: "auto", minWidth: 210, padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ink-100)" }}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenAdd}>
            + Thêm phim mới
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            marginTop: 14,
            padding: "10px 14px",
            borderRadius: 8,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span>✓ {notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            style={{ background: "none", border: "none", cursor: "pointer", color: "#065f46", fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          style={{
            marginTop: 14,
            padding: "10px 14px",
            borderRadius: 8,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span>✕ {errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner("")}
            style={{ background: "none", border: "none", cursor: "pointer", color: "#991b1b", fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Table matching Section 3.2.12 */}
      <div className="admin-card" style={{ padding: 0, overflow: "hidden", marginTop: 16 }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th style={{ width: 60 }}>Poster</th>
              <th>Tên phim &amp; Thể loại</th>
              <th>Thời lượng</th>
              <th>Hình thức chiếu</th>
              <th>Độ tuổi</th>
              <th>Điểm</th>
              <th>Trạng thái</th>
              <th style={{ textAlign: "right", width: 140 }}>Hành động</th>
            </tr>
          </thead>
          <tbody>
            {filteredFilms.map((film) => {
              const genreText = resolveFilmGenreText(film, categories);
              return (
                <tr key={film.id}>
                  <td>
                    <div
                      style={{
                        width: 44,
                        height: 60,
                        background: "var(--brand-50)",
                        borderRadius: 6,
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 22,
                        flexShrink: 0,
                      }}
                    >
                      {(film.posterUrl || film.thumbnail) &&
                      ((film.posterUrl || film.thumbnail).startsWith("http") ||
                        (film.posterUrl || film.thumbnail).startsWith("data:image")) ? (
                        <img
                          src={film.posterUrl || film.thumbnail}
                          alt={film.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, FALLBACK_POSTER)}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        film.thumbnail || "🎬"
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: "var(--ink-900)" }}>{film.title}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-500)", marginTop: 2 }}>
                      {genreText ? `${genreText} · ` : ""}Khởi chiếu: {film.releaseDate || "Đang chiếu"}
                    </div>
                  </td>
                  <td>{film.duration} phút</td>
                  <td>
                    <span className="badge badge-purple">{film.format || "2D, 3D"}</span>
                  </td>
                  <td>
                    <span className="badge badge-amber">{film.ageRating || "P"}</span>
                  </td>
                  <td>
                    <span style={{ fontWeight: 700, color: "var(--amber-500)" }}>★ {film.rating}</span>
                  </td>
                  <td>
                    <span className={`badge ${film.status === "Đang chiếu" ? "badge-green" : "badge-gray"}`}>
                      {film.status}
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      <button
                        type="button"
                        className="icon-action-btn view"
                        title="Xem chi tiết"
                        onClick={() => setViewFilm(film)}
                      >
                        👁️
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn edit"
                        title="Sửa phim"
                        onClick={() => handleOpenEdit(film)}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn delete"
                        title="Xóa phim"
                        onClick={() => handleRequestDelete(film)}
                      >
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredFilms.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 32, color: "var(--ink-500)" }}>
                  Không tìm thấy phim nào phù hợp.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Thêm/Sửa phim */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div
            ref={modalBodyRef}
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 580, maxHeight: "90vh", overflowY: "auto" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h3 style={{ margin: 0 }}>{editingFilm ? "Chỉnh sửa phim" : "Thêm phim mới"}</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{
                  background: "var(--ink-50)",
                  border: "1px solid var(--ink-200)",
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  cursor: "pointer",
                  fontWeight: 700,
                }}
                title="Đóng"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} noValidate style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 16 }}>
              <div>
                <label className="form-label">Tên phim *</label>
                <input
                  className="input-control"
                  style={{ width: "100%" }}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Ví dụ: Avatar: Dòng Chảy Của Nước"
                />
              </div>

              <div>
                <label className="form-label">Thể loại *</label>
                <input
                  className="input-control"
                  style={{ width: "100%" }}
                  value={formData.genre}
                  onChange={(e) => setFormData({ ...formData, genre: e.target.value })}
                  placeholder="Hành động, Khoa học viễn tưởng..."
                />
                {categories.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                    {categories.map((cat) => {
                      const active = activeGenreParts.some((p) => p === cat.title.toLowerCase());
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleGenreTag(cat.title)}
                          style={{
                            padding: "3px 9px",
                            borderRadius: 6,
                            fontSize: 11.5,
                            fontWeight: active ? 700 : 500,
                            border: active ? "1px solid var(--brand-600)" : "1px solid var(--ink-200)",
                            background: active ? "var(--brand-50)" : "#f8fafc",
                            color: active ? "var(--brand-700)" : "var(--ink-700)",
                            cursor: "pointer",
                          }}
                        >
                          {active ? `✓ ${cat.title}` : `+ ${cat.title}`}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="form-label">Ngày khởi chiếu *</label>
                  <input
                    type="date"
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.releaseDate}
                    onChange={(e) => setFormData({ ...formData, releaseDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Thời lượng (phút) *</label>
                  <input
                    type="number"
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.duration}
                    onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div>
                  <label className="form-label">Điểm đánh giá</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.rating}
                    onChange={(e) => setFormData({ ...formData, rating: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Độ tuổi</label>
                  <select
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.ageRating}
                    onChange={(e) => setFormData({ ...formData, ageRating: e.target.value })}
                  >
                    <option value="P">P - Phổ biến</option>
                    <option value="T13">T13 - Trên 13 tuổi</option>
                    <option value="T16">T16 - Trên 16 tuổi</option>
                    <option value="T18">T18 - Trên 18 tuổi</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Trạng thái</label>
                  <select
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  >
                    <option value="Đang chiếu">Đang chiếu</option>
                    <option value="Sắp chiếu">Sắp chiếu</option>
                    <option value="Ngừng chiếu">Ngừng chiếu</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="form-label">Hình thức chiếu</label>
                  <input
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.format}
                    onChange={(e) => setFormData({ ...formData, format: e.target.value })}
                    placeholder="2D, 3D, IMAX..."
                  />
                </div>
                <div>
                  <label className="form-label">Đạo diễn (cách nhau dấu phẩy)</label>
                  <input
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.directors}
                    onChange={(e) => setFormData({ ...formData, directors: e.target.value })}
                    placeholder="Christopher Nolan..."
                  />
                </div>
              </div>

              {/* URL Poster & Backdrop ảnh thật */}
              <div>
                <label className="form-label">Link ảnh Poster * (URL hoặc data:image)</label>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <input
                    className="input-control"
                    style={{ flex: 1 }}
                    value={formData.posterUrl || formData.thumbnail}
                    onChange={(e) =>
                      setFormData({ ...formData, posterUrl: e.target.value, thumbnail: e.target.value })
                    }
                    placeholder="https://... ảnh poster dọc"
                  />
                  {(formData.posterUrl || formData.thumbnail) &&
                    ((formData.posterUrl || formData.thumbnail).startsWith("http") ||
                      (formData.posterUrl || formData.thumbnail).startsWith("data:image")) && (
                      <img
                        src={formData.posterUrl || formData.thumbnail}
                        alt="Preview"
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImageError(e, FALLBACK_POSTER)}
                        style={{
                          width: 36,
                          height: 48,
                          objectFit: "cover",
                          borderRadius: 4,
                          border: "1px solid var(--ink-200)",
                        }}
                      />
                    )}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label className="form-label">Link ảnh Backdrop (ngang)</label>
                  <input
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.backdropUrl}
                    onChange={(e) => setFormData({ ...formData, backdropUrl: e.target.value })}
                    placeholder="https://... (tùy chọn)"
                  />
                </div>
                <div>
                  <label className="form-label">Link Trailer YouTube</label>
                  <input
                    className="input-control"
                    style={{ width: "100%" }}
                    value={formData.trailer}
                    onChange={(e) => setFormData({ ...formData, trailer: e.target.value })}
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                </div>
              </div>

              <div>
                <label className="form-label">Diễn viên (cách nhau dấu phẩy)</label>
                <input
                  className="input-control"
                  style={{ width: "100%" }}
                  value={formData.actors}
                  onChange={(e) => setFormData({ ...formData, actors: e.target.value })}
                  placeholder="Tom Cruise, Zendaya..."
                />
              </div>

              <div>
                <label className="form-label">Mô tả phim</label>
                <textarea
                  rows={3}
                  className="input-control"
                  style={{ width: "100%" }}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  style={{
                    padding: "8px 12px",
                    background: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    borderRadius: 6,
                    fontSize: 13,
                    color: "var(--red-500)",
                    fontWeight: 600,
                  }}
                >
                  ✕ {formError}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 6, paddingTop: 10, borderTop: "1px solid var(--ink-100)" }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingFilm ? "Cập nhật phim" : "Lưu phim"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Xem chi tiết */}
      {viewFilm && (
        <div className="modal-overlay" onClick={() => setViewFilm(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div
                style={{
                  width: 72,
                  height: 100,
                  background: "var(--brand-50)",
                  borderRadius: 8,
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 36,
                  flexShrink: 0,
                }}
              >
                {(viewFilm.posterUrl || viewFilm.thumbnail) &&
                ((viewFilm.posterUrl || viewFilm.thumbnail).startsWith("http") ||
                  (viewFilm.posterUrl || viewFilm.thumbnail).startsWith("data:image")) ? (
                  <img
                    src={viewFilm.posterUrl || viewFilm.thumbnail}
                    alt={viewFilm.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, FALLBACK_POSTER)}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  viewFilm.thumbnail || "🎬"
                )}
              </div>
              <div>
                <h3 style={{ fontSize: 18 }}>{viewFilm.title}</h3>
                <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  <span className="badge badge-purple">{viewFilm.format}</span>
                  <span className="badge badge-amber">{viewFilm.ageRating}</span>
                  <span className="badge badge-green">{viewFilm.status}</span>
                </div>
              </div>
            </div>
            <div style={{ marginTop: 16, fontSize: 13.5, color: "var(--ink-700)", lineHeight: 1.6 }}>
              <p><strong>Thể loại:</strong> {resolveFilmGenreText(viewFilm, categories) || "Chưa phân loại"}</p>
              <p><strong>Thời lượng:</strong> {viewFilm.duration} phút</p>
              <p><strong>Khởi chiếu:</strong> {viewFilm.releaseDate || "Đang chiếu"}</p>
              <p><strong>Điểm số:</strong> ★ {viewFilm.rating}/10</p>
              <p>
                <strong>Đạo diễn:</strong>{" "}
                {Array.isArray(viewFilm.directors) ? viewFilm.directors.join(", ") : viewFilm.directors || "Đang cập nhật"}
              </p>
              <p>
                <strong>Diễn viên:</strong>{" "}
                {Array.isArray(viewFilm.actors) ? viewFilm.actors.join(", ") : viewFilm.actors || "Đang cập nhật"}
              </p>
              <p style={{ marginTop: 8 }}><strong>Tóm tắt:</strong> {viewFilm.description}</p>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const target = viewFilm;
                  setViewFilm(null);
                  handleOpenEdit(target);
                }}
              >
                ✏️ Chỉnh sửa
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setViewFilm(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận xóa phim */}
      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <h3 style={{ margin: 0, color: "#991b1b" }}>Xác nhận xóa phim</h3>
            <p style={{ fontSize: 14, color: "var(--ink-700)", marginTop: 10, lineHeight: 1.5 }}>
              Bạn có chắc muốn xóa phim <strong>{deleteTarget.title}</strong> khỏi hệ thống không?
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDeleteTarget(null)}>
                Hủy
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ background: "var(--red-500)" }}
                onClick={handleConfirmDelete}
              >
                Xóa phim
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận khôi phục CSDL mẫu */}
      {confirmResetOpen && (
        <div className="modal-overlay" onClick={() => setConfirmResetOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <h3 style={{ margin: 0 }}>Khôi phục dữ liệu mẫu</h3>
            <p style={{ fontSize: 14, color: "var(--ink-700)", marginTop: 10, lineHeight: 1.5 }}>
              Khôi phục lại toàn bộ cơ sở dữ liệu mẫu ban đầu với 18 phim, 10 rạp và lịch chiếu mới? Mọi phim bạn thêm hoặc chỉnh sửa thủ công sẽ được đặt lại.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmResetOpen(false)}>
                Hủy
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleConfirmReset}>
                Đồng ý khôi phục
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}