-- =========================================================
-- MOVIX CINEMAX - SUPABASE DATABASE SCHEMA (POSTGRESQL)
-- Supabase Auth + owner/admin RLS + transactional booking RPC.
-- WARNING: On an existing project, back up first; this script drops legacy plaintext passwords.
-- =========================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. BẢNG USERS
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    username TEXT,
    full_name TEXT,
    email TEXT UNIQUE NOT NULL,
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    phone TEXT,
    address TEXT,
    avatar TEXT,
    role TEXT NOT NULL DEFAULT 'customer', -- Display only; authorization comes from Auth app_metadata.
    status TEXT NOT NULL DEFAULT 'active',
    point INTEGER NOT NULL DEFAULT 0,
    tier TEXT DEFAULT 'Thành viên',
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS point INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tier TEXT DEFAULT 'Thành viên';
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE;
-- Breaking migration: legacy plaintext passwords must be backed up before this file is run on an existing database.
ALTER TABLE users DROP COLUMN IF EXISTS password;
ALTER TABLE users DROP COLUMN IF EXISTS token;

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
    seat_types JSONB DEFAULT '{"vip_extra": 15000, "couple_price": 150000}'::jsonb,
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
ALTER TABLE showtimes ADD COLUMN IF NOT EXISTS seat_types JSONB DEFAULT '{"vip_extra": 15000, "couple_price": 150000}'::jsonb;
ALTER TABLE showtimes ALTER COLUMN seat_types SET DEFAULT '{"vip_extra": 15000, "couple_price": 150000}'::jsonb;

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

CREATE OR REPLACE FUNCTION public.movix_create_order(
    p_showtime_id TEXT,
    p_seat_keys JSONB,
    p_combo_quantities JSONB DEFAULT '[]'::jsonb,
    p_promotion_code TEXT DEFAULT NULL,
    p_payment_method TEXT DEFAULT 'VietQR'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
    v_user RECORD;
    v_showtime public.showtimes%ROWTYPE;
    v_room public.rooms%ROWTYPE;
    v_film public.films%ROWTYPE;
    v_cinema public.cinemas%ROWTYPE;
    v_order public.orders%ROWTYPE;
    v_promo public.promotions%ROWTYPE;
    v_row_record RECORD;
    v_row JSONB;
    v_row_type TEXT;
    v_row_name TEXT;
    v_row_count INTEGER;
    v_row_index INTEGER;
    v_row_total INTEGER;
    v_seat_key TEXT;
    v_seat_number INTEGER;
    v_seat_price NUMERIC;
    v_vip_extra NUMERIC;
    v_couple_price NUMERIC;
    v_seat_total NUMERIC := 0;
    v_combo_total NUMERIC := 0;
    v_discount NUMERIC := 0;
    v_subtotal NUMERIC;
    v_seat_details JSONB := '[]'::jsonb;
    v_combo_details JSONB := '[]'::jsonb;
    v_combo_item JSONB;
    v_combo RECORD;
    v_quantity INTEGER;
    v_ticket_code TEXT;
    v_ticket_qr_url TEXT;
    v_city TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Đăng nhập để đặt vé.';
    END IF;
    IF COALESCE(jsonb_typeof(p_seat_keys), '') <> 'array'
       OR jsonb_array_length(COALESCE(p_seat_keys, '[]'::jsonb)) = 0 THEN
        RAISE EXCEPTION 'Vui lòng chọn ít nhất một ghế.';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(p_seat_keys) AS requested(seat_key)
        GROUP BY requested.seat_key
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Danh sách ghế bị trùng.';
    END IF;

    SELECT id, auth_user_id, email, full_name, phone
    INTO v_user
    FROM public.users
    WHERE auth_user_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy hồ sơ tài khoản.';
    END IF;

    SELECT * INTO v_showtime
    FROM public.showtimes
    WHERE id = p_showtime_id
    FOR UPDATE;
    IF NOT FOUND OR (
        LOWER(COALESCE(v_showtime.status, '')) NOT LIKE '%hoạt động%'
        AND LOWER(COALESCE(v_showtime.status, '')) <> 'active'
    ) THEN
        RAISE EXCEPTION 'Suất chiếu không còn hoạt động.';
    END IF;
    IF v_showtime.date < TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
       OR (
           v_showtime.date = TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
           AND v_showtime.start_time <= TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI')
       ) THEN
        RAISE EXCEPTION 'Suất chiếu đã bắt đầu hoặc đã qua.';
    END IF;

    SELECT * INTO v_room FROM public.rooms WHERE id = v_showtime.room_id;
    SELECT * INTO v_film FROM public.films WHERE id = v_showtime.film_id;
    SELECT * INTO v_cinema FROM public.cinemas WHERE id = v_showtime.cinema_id;
    IF v_room.id IS NULL OR v_film.id IS NULL OR v_cinema.id IS NULL THEN
        RAISE EXCEPTION 'Thông tin suất chiếu không đầy đủ.';
    END IF;

    v_row_total := COALESCE(jsonb_array_length(v_room.seat_layout), 0);
    v_vip_extra := COALESCE((v_showtime.seat_types ->> 'vip_extra')::NUMERIC, 15000);
    v_couple_price := COALESCE((v_showtime.seat_types ->> 'couple_price')::NUMERIC, 150000);
    FOR v_seat_key IN SELECT jsonb_array_elements_text(p_seat_keys)
    LOOP
        IF EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(COALESCE(v_showtime.seats_booked, '[]'::jsonb)) booked(seat_key)
            WHERE booked.seat_key = v_seat_key
        ) THEN
            RAISE EXCEPTION 'Ghế % đã được đặt.', v_seat_key;
        END IF;

        v_row_type := NULL;
        FOR v_row_record IN
            SELECT rows.value, rows.ordinality::INTEGER AS row_index
            FROM jsonb_array_elements(COALESCE(v_room.seat_layout, '[]'::jsonb))
                WITH ORDINALITY AS rows(value, ordinality)
        LOOP
            v_row := v_row_record.value;
            v_row_name := v_row ->> 'row';
            IF v_row_name IS NOT NULL AND LEFT(v_seat_key, LENGTH(v_row_name)) = v_row_name THEN
                IF SUBSTRING(v_seat_key FROM LENGTH(v_row_name) + 1) !~ '^[0-9]+$' THEN
                    CONTINUE;
                END IF;
                v_seat_number := SUBSTRING(v_seat_key FROM LENGTH(v_row_name) + 1)::INTEGER;
                v_row_count := COALESCE((v_row ->> 'count')::INTEGER, 12);
                IF v_seat_number < 1 OR v_seat_number > v_row_count THEN
                    CONTINUE;
                END IF;
                v_row_type := LOWER(COALESCE(
                    NULLIF(v_row ->> 'type', ''),
                    CASE
                        WHEN COALESCE((v_row ->> 'couple')::BOOLEAN, FALSE) THEN 'couple'
                        WHEN COALESCE((v_row ->> 'vip')::BOOLEAN, FALSE)
                             OR v_row_record.row_index >= v_row_total - 2 THEN 'vip'
                        ELSE 'standard'
                    END
                ));
                EXIT;
            END IF;
        END LOOP;
        IF v_row_type IS NULL THEN
            RAISE EXCEPTION 'Ghế % không tồn tại trong phòng chiếu.', v_seat_key;
        END IF;

        v_seat_price := CASE
            WHEN v_row_type = 'couple' THEN v_couple_price / 2
            WHEN v_row_type = 'vip' THEN v_showtime.base_price + v_vip_extra
            ELSE v_showtime.base_price
        END;
        v_seat_total := v_seat_total + v_seat_price;
        v_seat_details := v_seat_details || jsonb_build_array(jsonb_build_object(
            'seatKey', v_seat_key,
            'type', v_row_type,
            'price', v_seat_price,
            'unitPrice', v_seat_price
        ));
    END LOOP;

    IF jsonb_typeof(COALESCE(p_combo_quantities, '[]'::jsonb)) <> 'array' THEN
        RAISE EXCEPTION 'Danh sách combo không hợp lệ.';
    END IF;
    FOR v_combo_item IN SELECT jsonb_array_elements(COALESCE(p_combo_quantities, '[]'::jsonb))
    LOOP
        v_quantity := (v_combo_item ->> 'quantity')::INTEGER;
        IF v_quantity < 1 THEN
            RAISE EXCEPTION 'Số lượng combo không hợp lệ.';
        END IF;
        SELECT id, name, price INTO v_combo
        FROM public.combofoods
        WHERE id = v_combo_item ->> 'id'
          AND (
              LOWER(COALESCE(status, 'active')) = 'active'
              OR LOWER(COALESCE(status, 'active')) LIKE '%hoạt động%'
          );
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Combo không tồn tại hoặc đã ngừng bán.';
        END IF;
        v_combo_total := v_combo_total + (v_combo.price * v_quantity);
        v_combo_details := v_combo_details || jsonb_build_array(jsonb_build_object(
            'id', v_combo.id,
            'comboId', v_combo.id,
            'name', v_combo.name,
            'quantity', v_quantity,
            'price', v_combo.price
        ));
    END LOOP;

    v_subtotal := v_seat_total + v_combo_total;
    IF NULLIF(TRIM(p_promotion_code), '') IS NOT NULL THEN
        SELECT * INTO v_promo
        FROM public.promotions
        WHERE UPPER(code) = UPPER(TRIM(p_promotion_code))
        FOR UPDATE;
        IF NOT FOUND
           OR (
               LOWER(COALESCE(v_promo.status, '')) <> 'active'
               AND LOWER(COALESCE(v_promo.status, '')) NOT LIKE '%hoạt động%'
           )
           OR v_promo.start_date > TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
           OR v_promo.end_date < TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
           OR (COALESCE(v_promo.usage_limit, 0) > 0 AND v_promo.used_count >= v_promo.usage_limit) THEN
            RAISE EXCEPTION 'Mã khuyến mãi không hợp lệ hoặc đã hết hạn.';
        END IF;
        IF COALESCE(v_promo.discount_percent, 0) > 0 THEN
            v_discount := ROUND(v_subtotal * v_promo.discount_percent / 100);
            IF COALESCE(v_promo.max_discount, 0) > 0 THEN
                v_discount := LEAST(v_discount, v_promo.max_discount);
            END IF;
        ELSE
            v_discount := LEAST(COALESCE(v_promo.max_discount, 0), v_subtotal);
        END IF;
        v_discount := GREATEST(0, LEAST(v_discount, v_subtotal));
        UPDATE public.promotions
        SET used_count = COALESCE(used_count, 0) + 1
        WHERE id = v_promo.id;
    END IF;

    SELECT city.name INTO v_city
    FROM public.cities city
    WHERE city.id = v_cinema.city_id;
    v_ticket_code := 'MVX-' || UPPER(SUBSTRING(REPLACE(pg_catalog.gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 10));
    v_ticket_qr_url := 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' || v_ticket_code;

    INSERT INTO public.orders (
        id, ticket_code, user_id, user_name, phone, email,
        film_id, film_title, poster_url, cinema_id, cinema_name, room_name, city,
        showtime_id, showtime_date, showtime_time, seats, combo_foods,
        seat_subtotal, combo_subtotal, promotion_code, discount_amount, total_amount,
        ticket_qr_url, payment_method, payment_status, order_status
    )
    VALUES (
        pg_catalog.gen_random_uuid()::TEXT, v_ticket_code, v_user.id, v_user.full_name, v_user.phone, v_user.email,
        v_film.id, v_film.title, COALESCE(v_film.poster_url, v_film.thumbnail), v_cinema.id, v_cinema.name,
        v_room.name, v_city, v_showtime.id, v_showtime.date, v_showtime.start_time,
        v_seat_details, v_combo_details, v_seat_total, v_combo_total, NULLIF(TRIM(p_promotion_code), ''),
        v_discount, GREATEST(0, v_subtotal - v_discount), v_ticket_qr_url,
        LEFT(COALESCE(p_payment_method, 'VietQR'), 50), 'pending', 'pending'
    )
    RETURNING * INTO v_order;

    UPDATE public.showtimes
    SET seats_booked = COALESCE(seats_booked, '[]'::jsonb) || p_seat_keys,
        updated_at = NOW()
    WHERE id = v_showtime.id;
    RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.movix_cancel_order(p_order_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
    v_user_id TEXT;
    v_order public.orders%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Đăng nhập để hủy vé.';
    END IF;
    SELECT id INTO v_user_id
    FROM public.users
    WHERE auth_user_id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy hồ sơ tài khoản.';
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id AND user_id = v_user_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Không tìm thấy đơn vé của tài khoản.';
    END IF;
    IF v_order.order_status <> 'pending' THEN
        RAISE EXCEPTION 'Chỉ đơn đang chờ thanh toán/xác nhận mới có thể tự hủy.';
    END IF;
    IF v_order.showtime_date < TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
       OR (
           v_order.showtime_date = TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')
           AND v_order.showtime_time <= TO_CHAR(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI')
       ) THEN
        RAISE EXCEPTION 'Suất chiếu đã bắt đầu hoặc đã qua.';
    END IF;

    UPDATE public.showtimes showtime
    SET seats_booked = COALESCE((
        SELECT JSONB_AGG(booked.seat_key)
        FROM JSONB_ARRAY_ELEMENTS_TEXT(COALESCE(showtime.seats_booked, '[]'::jsonb)) booked(seat_key)
        WHERE NOT EXISTS (
            SELECT 1
            FROM JSONB_ARRAY_ELEMENTS(v_order.seats) ordered(seat)
            WHERE ordered.seat ->> 'seatKey' = booked.seat_key
        )
    ), '[]'::jsonb),
    updated_at = NOW()
    WHERE showtime.id = v_order.showtime_id;

    UPDATE public.orders
    SET order_status = 'cancelled',
        cancelled_by = v_user_id,
        cancelled_at = NOW(),
        updated_at = NOW()
    WHERE id = v_order.id;
    IF v_order.promotion_code IS NOT NULL THEN
        UPDATE public.promotions
        SET used_count = GREATEST(0, COALESCE(used_count, 0) - 1)
        WHERE UPPER(code) = UPPER(v_order.promotion_code);
    END IF;
    RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.movix_create_order(TEXT, JSONB, JSONB, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.movix_cancel_order(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.movix_create_order(TEXT, JSONB, JSONB, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.movix_cancel_order(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.movix_is_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
    SELECT COALESCE(
        (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'administrator', 'employee', 'staff'),
        FALSE
    );
$$;

CREATE OR REPLACE FUNCTION public.movix_sync_auth_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    profile_email TEXT;
    profile_name TEXT;
    profile_phone TEXT;
BEGIN
    profile_email := LOWER(TRIM(NEW.email));
    profile_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(profile_email, '@', 1));
    profile_phone := NULLIF(TRIM(NEW.raw_user_meta_data ->> 'phone'), '');

    UPDATE public.users
    SET email = profile_email,
        full_name = COALESCE(NULLIF(public.users.full_name, ''), profile_name),
        phone = COALESCE(public.users.phone, profile_phone),
        role = COALESCE(NEW.raw_app_meta_data ->> 'role', 'customer'),
        updated_at = NOW()
    WHERE auth_user_id = NEW.id;
    IF FOUND THEN
        RETURN NEW;
    END IF;

    UPDATE public.users
    SET auth_user_id = NEW.id,
        email = profile_email,
        full_name = COALESCE(NULLIF(public.users.full_name, ''), profile_name),
        phone = COALESCE(public.users.phone, profile_phone),
        role = COALESCE(NEW.raw_app_meta_data ->> 'role', 'customer'),
        updated_at = NOW()
    WHERE id = (
        SELECT id
        FROM public.users
        WHERE LOWER(email) = profile_email AND auth_user_id IS NULL
        ORDER BY created_at
        LIMIT 1
    );
    IF FOUND THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.users (id, auth_user_id, username, full_name, email, phone, role, status)
    VALUES (
        NEW.id::TEXT,
        NEW.id,
        COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'username', ''), split_part(profile_email, '@', 1)),
        profile_name,
        profile_email,
        profile_phone,
        COALESCE(NEW.raw_app_meta_data ->> 'role', 'customer'),
        'active'
    )
    ON CONFLICT (email) DO UPDATE
    SET auth_user_id = EXCLUDED.auth_user_id,
        full_name = COALESCE(NULLIF(public.users.full_name, ''), EXCLUDED.full_name),
        phone = COALESCE(public.users.phone, EXCLUDED.phone),
        role = COALESCE(NEW.raw_app_meta_data ->> 'role', 'customer'),
        updated_at = NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS movix_auth_profile_sync ON auth.users;
CREATE TRIGGER movix_auth_profile_sync
AFTER INSERT OR UPDATE ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.movix_sync_auth_profile();

DO $$
DECLARE
    policy_row RECORD;
BEGIN
    FOR policy_row IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('users', 'categories', 'cities', 'cinemas', 'rooms', 'films', 'showtimes', 'comments', 'promotions', 'combofoods', 'orders')
    LOOP
        EXECUTE format('DROP POLICY %I ON %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
    END LOOP;
END $$;

DO $$
DECLARE
    tbl TEXT;
    catalog_tables TEXT[] := ARRAY['categories', 'cities', 'cinemas', 'rooms', 'films', 'showtimes', 'promotions', 'combofoods'];
    all_tables TEXT[] := ARRAY['users', 'categories', 'cities', 'cinemas', 'rooms', 'films', 'showtimes', 'comments', 'promotions', 'combofoods', 'orders'];
BEGIN
    FOREACH tbl IN ARRAY all_tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', tbl);
    END LOOP;

    FOREACH tbl IN ARRAY catalog_tables LOOP
        EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', tbl || '_public_read', tbl);
        EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.movix_is_staff()) WITH CHECK (public.movix_is_staff())', tbl || '_staff_write', tbl);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
        EXECUTE format('GRANT SELECT ON public.%I TO anon', tbl);
    END LOOP;
END $$;

CREATE POLICY users_read_self_or_staff ON public.users
FOR SELECT TO authenticated
USING (auth_user_id = auth.uid() OR public.movix_is_staff());
CREATE POLICY users_update_self ON public.users
FOR UPDATE TO authenticated
USING (auth_user_id = auth.uid())
WITH CHECK (auth_user_id = auth.uid());
GRANT SELECT ON public.users TO authenticated;
REVOKE UPDATE (email, auth_user_id, role, status, point, tier, deleted) ON public.users FROM authenticated;
GRANT UPDATE (username, full_name, phone, address, avatar) ON public.users TO authenticated;

CREATE POLICY comments_public_read ON public.comments
FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY comments_insert_self ON public.comments
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = comments.user_id AND u.auth_user_id = auth.uid())
);
CREATE POLICY comments_update_owner_or_staff ON public.comments
FOR UPDATE TO authenticated
USING (
    public.movix_is_staff()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = comments.user_id AND u.auth_user_id = auth.uid())
)
WITH CHECK (
    public.movix_is_staff()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = comments.user_id AND u.auth_user_id = auth.uid())
);
CREATE POLICY comments_delete_owner_or_staff ON public.comments
FOR DELETE TO authenticated
USING (
    public.movix_is_staff()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = comments.user_id AND u.auth_user_id = auth.uid())
);
GRANT SELECT ON public.comments TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.comments TO authenticated;

CREATE POLICY orders_read_owner_or_staff ON public.orders
FOR SELECT TO authenticated
USING (
    public.movix_is_staff()
    OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = orders.user_id AND u.auth_user_id = auth.uid())
);
CREATE POLICY orders_insert_staff ON public.orders
FOR INSERT TO authenticated WITH CHECK (public.movix_is_staff());
CREATE POLICY orders_update_staff ON public.orders
FOR UPDATE TO authenticated
USING (public.movix_is_staff()) WITH CHECK (public.movix_is_staff());
CREATE POLICY orders_delete_staff ON public.orders
FOR DELETE TO authenticated USING (public.movix_is_staff());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;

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
REVOKE ALL ON public.movies FROM anon, authenticated;
GRANT SELECT ON public.movies TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
