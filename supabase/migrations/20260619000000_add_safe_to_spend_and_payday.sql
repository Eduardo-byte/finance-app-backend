-- Migration: Add safe_to_spend and payday columns
-- Created at: 20260619000000

-- 1. Add included_in_safe_to_spend to accounts table
alter table public.accounts 
add column included_in_safe_to_spend boolean default true not null;

-- 2. Add payday_day and minimum_safe_buffer to profiles table
alter table public.profiles 
add column payday_day int default 1 not null,
add column minimum_safe_buffer numeric default 0 not null;

