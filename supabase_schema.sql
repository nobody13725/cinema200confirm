-- =========================================================
-- MOVIX CINEMAX - SUPABASE DATABASE SCHEMA (POSTGRESQL)
-- Bản đầy đủ 11 bảng (Đồng bộ hoàn toàn Local Repository <-> Supabase Cloud)
-- An toàn khi chạy mới hoặc nâng cấp schema cũ (idempotent)
-- =========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. BẢNG USERS
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    username TEXT,
    full_name TEXT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    avatar TEXT,
    role TEXT NOT NULL DEFAULT 'customer', -- 'admin' | 'employee' | 'customer'
    status TEXT NOT NULL DEFAULT 'active',
    point INTEGER NOT NULL DEFAULT 0,
    tier TEXT DEFAULT 'Thành viên',
    token TEXT,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS point INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tier TEXT DEFAULT 'Thành viên';

-- 2. BẢNG CATEGORIES (Thể loại phim)
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    title TEXT NOT NULL UNIQUE
);

-- 3. BẢNG CITIES (Thành phố)
CREATE TABLE IF NOT EXISTS cities (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL UNIQUE
);

-- 4. BẢNG CINEMAS (Rạp chiếu phim)
CREATE TABLE IF NOT EXISTS cinemas (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    hotline TEXT,
    amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'Hoạt động',
    avatar TEXT,
    banner TEXT,
    description TEXT,
    city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cinemas ADD COLUMN IF NOT EXISTS hotline TEXT;
ALTER TABLE cinemas ADD COLUMN IF NOT EXISTS amenities JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cinemas ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Hoạt động';
ALTER TABLE cinemas ADD COLUMN IF NOT EXISTS banner TEXT;

-- 5. BẢNG ROOMS (Phòng chiếu)
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    cinema_id TEXT REFERENCES cinemas(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    seat_layout JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. BẢNG FILMS (Phim)
CREATE TABLE IF NOT EXISTS films (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    title TEXT NOT NULL,
    other_titles JSONB DEFAULT '[]'::jsonb,
    category_ids JSONB DEFAULT '[]'::jsonb,
    genre TEXT,
    actors JSONB DEFAULT '[]'::jsonb,
    directors JSONB DEFAULT '[]'::jsonb,
    rating NUMERIC DEFAULT 8.0,
    release_date TEXT,
    duration INTEGER NOT NULL DEFAULT 120,
    age_rating TEXT DEFAULT 'P',
    trailer TEXT,
    thumbnail TEXT,
    poster_url TEXT,
    backdrop_url TEXT,
    format TEXT DEFAULT '2D Digital',
    language TEXT DEFAULT 'Tiếng Anh - Phụ đề Tiếng Việt',
    subtitles TEXT DEFAULT 'Phụ đề Tiếng Việt',
    description TEXT,
    status TEXT NOT NULL DEFAULT 'Đang chiếu', -- 'Đang chiếu' | 'Sắp chiếu' | 'Ngừng chiếu'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE films ADD COLUMN IF NOT EXISTS genre TEXT;
ALTER TABLE films ADD COLUMN IF NOT EXISTS poster_url TEXT;
ALTER TABLE films ADD COLUMN IF NOT EXISTS backdrop_url TEXT;
ALTER TABLE films ADD COLUMN IF NOT EXISTS format TEXT DEFAULT '2D Digital';

-- 7. BẢNG SHOWTIMES (Suất chiếu)
-- Lưu date (YYYY-MM-DD) & start_time ('10:15') dạng TEXT khớp trực tiếp app Movix
CREATE TABLE IF NOT EXISTS showtimes (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    film_id TEXT REFERENCES films(id) ON DELETE CASCADE,
    cinema_id TEXT REFERENCES cinemas(id) ON DELETE CASCADE,
    room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,
    date TEXT NOT NULL DEFAULT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD'),
    start_time TEXT NOT NULL DEFAULT '19:00',
    end_time TEXT,
    base_price NUMERIC NOT NULL DEFAULT 85000,
    total_seats INTEGER NOT NULL DEFAULT 96,
    seat_types JSONB DEFAULT '{"vip_extra": 20000}'::jsonb,
    seats JSONB DEFAULT '[]'::jsonb,
    seats_booked JSONB DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'Đang hoạt động',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'showtimes' AND column_name = 'start_time' AND data_type LIKE 'timestamp%'
    ) THEN
        ALTER TABLE showtimes ALTER COLUMN start_time TYPE TEXT USING TO_CHAR(start_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI');
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'showtimes' AND column_name = 'end_time' AND data_type LIKE 'timestamp%'
    ) THEN
        ALTER TABLE showtimes ALTER COLUMN end_time TYPE TEXT USING TO_CHAR(end_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI');
    END IF;
END $$;

ALTER TABLE showtimes ALTER COLUMN end_time DROP NOT NULL;
ALTER TABLE showtimes ADD COLUMN IF NOT EXISTS date TEXT NOT NULL DEFAULT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD');
ALTER TABLE showtimes ADD COLUMN IF NOT EXISTS total_seats INTEGER NOT NULL DEFAULT 96;
ALTER TABLE showtimes ADD COLUMN IF NOT EXISTS seats_booked JSONB DEFAULT '[]'::jsonb;
ALTER TABLE showtimes ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Đang hoạt động';

-- 8. BẢNG COMMENTS (Bình luận & đánh giá)
CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT,
    avatar TEXT,
    film_id TEXT REFERENCES films(id) ON DELETE CASCADE,
    film_title TEXT,
    rate INTEGER NOT NULL CHECK (rate >= 1 AND rate <= 5),
    content TEXT,
    verified_watch BOOLEAN NOT NULL DEFAULT FALSE,
    report BOOLEAN NOT NULL DEFAULT FALSE,
    reported_by TEXT,
    report_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE comments ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS film_title TEXT;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS verified_watch BOOLEAN NOT NULL DEFAULT FALSE;

-- 9. BẢNG PROMOTIONS (Khuyến mãi)
CREATE TABLE IF NOT EXISTS promotions (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    code TEXT NOT NULL UNIQUE,
    title TEXT,
    description TEXT,
    discount_percent NUMERIC DEFAULT 0,
    max_discount NUMERIC DEFAULT 0,
    start_date TEXT NOT NULL DEFAULT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD'),
    end_date TEXT NOT NULL DEFAULT TO_CHAR(CURRENT_DATE + INTERVAL '30 days', 'YYYY-MM-DD'),
    conditions JSONB DEFAULT '{}'::jsonb,
    usage_limit INTEGER DEFAULT 100,
    used_count INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Đang hoạt động',
    category TEXT DEFAULT 'Vé xem phim',
    film_title TEXT DEFAULT 'Tất cả phim',
    banner_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE promotions ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Vé xem phim';
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS film_title TEXT DEFAULT 'Tất cả phim';
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS banner_url TEXT;

-- 10. BẢNG COMBOFOODS (Đồ ăn & Combo bắp nước)
CREATE TABLE IF NOT EXISTS combofoods (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL,
    image TEXT,
    price NUMERIC NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active'
);

-- 11. BẢNG ORDERS (Đơn đặt vé)
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    ticket_code TEXT NOT NULL UNIQUE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    user_name TEXT,
    phone TEXT,
    email TEXT,
    film_id TEXT REFERENCES films(id) ON DELETE SET NULL,
    film_title TEXT,
    poster_url TEXT,
    cinema_id TEXT REFERENCES cinemas(id) ON DELETE SET NULL,
    cinema_name TEXT,
    room_name TEXT,
    city TEXT,
    showtime_id TEXT REFERENCES showtimes(id) ON DELETE SET NULL,
    showtime_date TEXT,
    showtime_time TEXT,
    seats JSONB NOT NULL DEFAULT '[]'::jsonb,
    combo_foods JSONB DEFAULT '[]'::jsonb,
    seat_subtotal NUMERIC NOT NULL DEFAULT 0,
    combo_subtotal NUMERIC NOT NULL DEFAULT 0,
    promotion_code TEXT,
    discount_amount NUMERIC NOT NULL DEFAULT 0,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    ticket_qr_url TEXT,
    payment_method TEXT NOT NULL DEFAULT 'PayOS',
    payment_status TEXT NOT NULL DEFAULT 'paid',
    transaction_id TEXT,
    pay_redirect_url TEXT,
    order_status TEXT NOT NULL DEFAULT 'confirmed', -- 'pending' | 'confirmed' | 'cancelled' | 'used' | 'expired'
    approved_by TEXT,
    approved_at TIMESTAMPTZ,
    checked_in_by TEXT,
    checked_in_at TIMESTAMPTZ,
    cancelled_by TEXT,
    cancelled_at TIMESTAMPTZ,
    watched_at TIMESTAMPTZ,
    redeemed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS film_id TEXT REFERENCES films(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS film_title TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS poster_url TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cinema_id TEXT REFERENCES cinemas(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cinema_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS room_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS showtime_date TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS showtime_time TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checked_in_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS watched_at TIMESTAMPTZ;

-- Bật RLS kèm Policy chuẩn cho phép ứng dụng Movix (anon / authenticated / sb_publishable key) đọc & đồng bộ 11 bảng
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'users',
        'categories',
        'cities',
        'cinemas',
        'rooms',
        'films',
        'showtimes',
        'comments',
        'promotions',
        'combofoods',
        'orders'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('DROP POLICY IF EXISTS "movix_public_access" ON public.%I', tbl);
        EXECUTE format(
            'CREATE POLICY "movix_public_access" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)',
            tbl
        );
    END LOOP;
END $$;

-- Đưa các bảng nghiệp vụ vào publication để ứng dụng nhận cập nhật Realtime
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'users',
        'categories',
        'cities',
        'cinemas',
        'rooms',
        'films',
        'showtimes',
        'comments',
        'promotions',
        'combofoods',
        'orders'
    ];
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        FOREACH tbl IN ARRAY tables LOOP
            IF NOT EXISTS (
                SELECT 1 FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = tbl
            ) THEN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
            END IF;
        END LOOP;
    ELSE
        RAISE EXCEPTION 'Supabase Realtime publication "supabase_realtime" was not found';
    END IF;
END $$;

-- View tương thích public.movies ánh xạ trực tiếp từ public.films (không trùng lặp dữ liệu, tuân thủ RLS security_invoker)
CREATE OR REPLACE VIEW public.movies
WITH (security_invoker = true) AS
SELECT * FROM public.films;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
