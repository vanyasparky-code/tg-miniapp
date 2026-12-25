-- Run after fixture and migration in isolated DB. Every assertion must succeed.
set role service_role;
do $$declare result jsonb;begin
 if not public.redaktop_yandex_candidates('alpha-test') then raise exception 'expected native Yandex candidate';end if;
 if public.redaktop_yandex_candidates('external@example.invalid') then raise exception 'external email candidate';end if;
 result=public.redaktop_yandex_preflight(repeat('a',48),'alpha-test','alpha.test@yandex.ru');if result->>'status'<>'ready' then raise exception 'preflight: %',result;end if;
 result=public.redaktop_yandex_preflight(repeat('a',48),'wrong-login','alpha.test@yandex.ru');if result->>'status'<>'not_eligible' then raise exception 'wrong login accepted';end if;
 result=public.redaktop_yandex_preflight(repeat('d',48),'delta.test','delta.test@yandex.ru');if result->>'status'<>'not_eligible' then raise exception 'unconfirmed accepted';end if;
 result=public.redaktop_yandex_preflight(repeat('e',48),'external','external@example.invalid');if result->>'status'<>'not_eligible' then raise exception 'external accepted';end if;
 result=public.redaktop_yandex_preflight(repeat('f',48),'epsilon.test','epsilon.test@yandex.ru');if result->>'status'<>'conflict' then raise exception 'upload conflict not blocked';end if;
 result=public.redaktop_yandex_link_commit(repeat('a',48),'alpha-test','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','alpha.test@yandex.ru');if result->>'status'<>'linked' then raise exception 'link failed: %',result;end if;
 result=public.redaktop_yandex_link_commit(repeat('a',48),'alpha-test','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','alpha.test@yandex.ru');if result->>'status'<>'linked' then raise exception 'not idempotent';end if;
 result=public.redaktop_yandex_lookup(repeat('a',48));if result->>'target_auth_user_id'<>'10000000-0000-4000-8000-000000000001' then raise exception 'wrong mapping';end if;
 if not public.redaktop_yandex_source_linked('20000000-0000-4000-8000-000000000001') then raise exception 'stale source not fenced';end if;
 if public.redaktop_yandex_source_linked('10000000-0000-4000-8000-000000000001') then raise exception 'canonical account fenced';end if;
end$$;
reset role;
do $$begin
 if (select balance_tokens from public.app_users where id='30000000-0000-4000-8000-000000000001')<>1 then raise exception 'balance changed';end if;
 if (select balance_tokens from public.app_users where id='40000000-0000-4000-8000-000000000001')<>0 then raise exception 'source changed';end if;
 begin insert into public.token_payments values('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','pending');raise exception 'source payment allowed';exception when sqlstate '55000' then null;end;
 begin update public.app_users set balance_tokens=5 where id='40000000-0000-4000-8000-000000000001';raise exception 'source balance write allowed';exception when sqlstate '55000' then null;end;
 begin insert into storage.objects values('50000000-0000-4000-8000-000000000001','web-uploads','20000000-0000-4000-8000-000000000001/file');raise exception 'source upload allowed';exception when sqlstate '55000' then null;end;
 if has_function_privilege('authenticated','public.redaktop_yandex_link_commit(text,text,uuid,uuid,text)','EXECUTE') then raise exception 'authenticated can call link commit';end if;
 if has_function_privilege('anon','public.redaktop_yandex_preflight(text,text,text)','EXECUTE') then raise exception 'anon can enumerate accounts';end if;
end$$;
