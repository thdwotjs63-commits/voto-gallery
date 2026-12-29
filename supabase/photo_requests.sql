-- 사진 리퀘스트 박스: 팬들이 "이 팀 이 선수 찍어주세요" 신청
-- Supabase SQL Editor 에 붙여넣고 Run

create table if not exists public.photo_requests (
  id          uuid primary key default gen_random_uuid(),
  team        text not null,              -- 팀 라벨 (예: "SOOP"), 직접입력이면 "기타"
  player      text not null,              -- 선수 라벨 (예: "3 김다인") 또는 직접입력 이름
  is_custom   boolean not null default false,  -- 로스터에 없어 직접 입력했는지
  email       text,                       -- 선택: 알림 받을 이메일
  memo        text,                       -- 선택: 한줄 메모
  status      text not null default 'new',-- new | done (사진 올림/처리 완료)
  notified_at timestamptz,                -- 이메일 발송 시각(2단계)
  created_at  timestamptz not null default now()
);

-- 집계·정렬에 자주 쓰는 컬럼 인덱스
create index if not exists photo_requests_player_idx on public.photo_requests (player);
create index if not exists photo_requests_created_idx on public.photo_requests (created_at desc);
create index if not exists photo_requests_status_idx on public.photo_requests (status);

-- RLS: 공개 폼은 anon 이 INSERT 만 가능. 읽기/수정은 service_role(관리 API)만.
alter table public.photo_requests enable row level security;

drop policy if exists "anon can insert requests" on public.photo_requests;
create policy "anon can insert requests"
  on public.photo_requests for insert
  to anon
  with check (true);
