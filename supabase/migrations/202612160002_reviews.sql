-- Apply after 202612160001_tishe.sql. No source venues or reports are replaced.
begin;
alter table tishe_private.reports
  add column if not exists visit_date date,
  add column if not exists visit_period text check (visit_period in ('Утром','Днём','Вечером','Ночью')),
  add column if not exists conditions text[] not null default '{}' check (
    conditions <@ array['В будни','В выходной','В наушниках','С шумоподавлением','В отдельной зоне','На мероприятии']
    and not (conditions @> array['В будни','В выходной']));

-- Widen only the two enumerations from the previous migration.
alter table tishe_private.reports
  drop constraint if exists reports_light_check,
  drop constraint if exists reports_crowd_check;
alter table tishe_private.reports
  add constraint reports_light_check check(cardinality(light) between 1 and 6 and
    light <@ array['Мягкое','Естественное','Умеренное искусственное','Яркое','Приглушённое','Мерцающее','Не знаю']),
  add constraint reports_crowd_check check(crowd in ('Мало','Умеренно','Много','Зависит от времени','Не знаю'));

-- Separate approved, anonymous research text from visitor scores to avoid counting the same observation twice.
create table if not exists tishe_private.research (
  ref text primary key,
  venue_id text not null references tishe_private.venues(id),
  original_text text not null check(length(btrim(original_text)) between 1 and 5000),
  period text, published boolean not null default false
);
alter table tishe_private.research enable row level security;
revoke all on tishe_private.research from public,anon,authenticated;

create or replace function tishe_private.refresh(place_key text) returns void
language plpgsql security definer set search_path='' as $$
declare
  v tishe_private.venues%rowtype;
  body jsonb; stats jsonb; traits jsonb;
  votes int; level int; quiet boolean; lights text[];
  sounds text; lighting text; people text; extras text; notes jsonb;
begin
  select * into v from tishe_private.venues where id=place_key for update;
  if not found then return; end if;
  select count(*),
    case when count(distinct noise)=1 then case min(noise)
      when 'Тихо' then 0 when 'Умеренно' then 1 when 'Громко' then 2 when 'Зависит от зоны' then 3 else 4 end else 4 end,
    bool_and('Есть тихие зоны'=any(features)),
    tishe_private.distribution(array_agg(noise)),
    tishe_private.distribution(array_agg(array_to_string(light,', '))),
    tishe_private.distribution(array_agg(case crowd when 'Мало' then 'Мало людей' when 'Много' then 'Многолюдно' else crowd end)),
    tishe_private.distribution(array_agg(array_to_string(features,', ')))
  into votes,level,quiet,sounds,lighting,people,extras
  from tishe_private.reports where venue_id=v.id and status='published';

  -- A hidden or unapproved community place has no row in the public table.
  if v.hidden or (v.origin='community' and votes=0) then
    delete from public.places where id=v.id;
    return;
  end if;
  body := v.original || jsonb_build_object('id',v.id);
  if exists(select from tishe_private.research where venue_id=v.id and published) then
    body:=body || jsonb_build_object('research',(
       select jsonb_agg(jsonb_build_object('source','research','text',original_text,'period',period) order by ref)
       from tishe_private.research where venue_id=v.id and published));
  end if;
  if votes>0 then
    select array(select l from tishe_private.reports r cross join lateral unnest(r.light) l
      where r.venue_id=v.id and r.status='published' and l<>'Не знаю'
      group by l having count(distinct r.id)=votes order by l) into lights;
    select coalesce(jsonb_agg(a.comment),'[]'::jsonb) into notes from
      (select comment from tishe_private.reports where venue_id=v.id and status='published' and comment<>''
       order by created_at desc,id limit 15) a;
    traits:=jsonb_build_object('noise',level,'noiseLabel',sounds,'crowd',people,'light',lighting,
      'consistentLight',lights,'quiet',quiet);
    stats:=jsonb_build_object('count',votes,'noise',sounds,'crowd',people,'light',lighting,
      'features',extras,'comments',notes,'lastObserved',null,
      'entries',(select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'source','visitor','text',comment,'period',visit_period,
        'date',to_char(visit_date,'DD.MM.YYYY'),'conditions',conditions,
        'noise',noise,'light',light,'crowd',case crowd when 'Мало' then 'Мало людей' when 'Много' then 'Много людей' else crowd end))
        order by created_at desc,id)
        from tishe_private.reports where venue_id=v.id and status='published'));
    if v.origin='community' then
      body:=body || traits || jsonb_build_object('reports',stats,'community',true,'zones','[]'::jsonb,
        'feature','Добавлено пользователем','area',body->>'city');
    else
      body:=body || jsonb_build_object('reports',stats || jsonb_build_object('traits',traits));
    end if;
  end if;
  insert into public.places as p(id,position,card) values(v.id,v.position,body)
  on conflict (id) do update set card=excluded.card,updated_at=now()
    where p.card is distinct from excluded.card;
end;
$$;

-- Recompute automatically when a moderator changes visibility in the private schema.
create or replace function public.tishe_submit(p_author text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  venue tishe_private.venues%rowtype;
  prior tishe_private.reports%rowtype;
  ck text:=tishe_private.norm(p_data->>'city');
  nk text:=tishe_private.norm(p_data->>'name');
  ak text:=tishe_private.norm(p_data->>'addr');
  lat float8:=(p_data#>>'{point,0}')::float8;
  lon float8:=(p_data#>>'{point,1}')::float8;
  target text:=nullif(p_data->>'target','');
  fingerprint text:=encode(sha256(convert_to((p_data-'id')::text,'UTF8')),'hex');
  created boolean:=false;
  pending boolean:=coalesce((p_data->>'review')::boolean,false);
  lights text[]:=array(select jsonb_array_elements_text(p_data->'light'));
  extras text[]:=array(select jsonb_array_elements_text(p_data->'features'));
begin
  if p_author is null or p_author !~ '^[0-9a-f]{64}$' or
     (p_data->>'id') is null or (p_data->>'id') !~ '^[0-9a-f]{24}$' or
     coalesce(ck,'')='' or coalesce(nk,'')='' or coalesce(ak,'')='' or
     length(p_data->>'name')>100 or length(p_data->>'addr')>180 or length(p_data->>'city')>70 or
     nullif(p_data->>'kind','') is null or length(p_data->>'kind')>80 or
     (p_data->'confirmed') is distinct from 'true'::jsonb or
     jsonb_array_length(p_data->'point')<>2 or lat is null or lon is null or abs(lat)>85 or abs(lon)>180 or
     not exists(select from tishe_private.venues where origin='catalog' and city_key=ck)
     then raise exception 'INVALID_INPUT' using errcode='22023'; end if;

  -- Serialize the quota and the name/address lookup. Locks are released on commit or rollback.
  perform pg_advisory_xact_lock(hashtextextended('tishe:owner:'||p_author,0));
  perform pg_advisory_xact_lock(hashtextextended('tishe:place:'||ck||':'||nk,1));
  select * into prior from tishe_private.reports
    where author_key=p_author and request_key=p_data->>'id';
  if found and prior.submission_hash<>fingerprint then
    raise exception 'KEY_REUSED' using errcode='22023';
  end if;
  if prior.id is null then
    select * into prior from tishe_private.reports where author_key=p_author and submission_hash=fingerprint
      and created_at > now()-interval '10 minutes' order by created_at desc limit 1;
  end if;
  if prior.id is not null then
    if prior.status='published' and exists(select from public.places where id=prior.venue_id and status='published') then
      return jsonb_build_object('status','published','place',prior.venue_id,'created',prior.created_place);
    end if;
    return jsonb_build_object('status','pending');
  end if;
  if (select count(*) from tishe_private.reports where author_key=p_author and created_at>now()-interval '1 hour')>=10 then
    raise exception 'RATE_LIMIT';
  end if;

  select * into venue from tishe_private.venues where city_key=ck and name_key=nk and addr_key=ak for update;
  if target is not null and (venue.id is distinct from target or venue.original->>'kind'<>p_data->>'kind') then
    raise exception 'BAD_TARGET' using errcode='22023';
  end if;
  if venue.id is null then
    -- Same name within approximately 60 m, different address spelling. Hold for review.
    select * into venue from tishe_private.venues where city_key=ck and name_key=nk
      and abs((original#>>'{point,0}')::float8-lat)<0.00055 and abs((original#>>'{point,1}')::float8-lon)<0.0009
      order by position limit 1 for update;
    if found then pending:=true; end if;
  end if;
  if venue.id is null then
    if not exists(select from tishe_private.venues where origin='catalog' and city_key=ck
        and abs((original#>>'{point,0}')::float8-lat)<0.8 and abs((original#>>'{point,1}')::float8-lon)<1.4)
      then pending:=true; end if;
    insert into tishe_private.venues(original,origin) values
      (jsonb_build_object('city',p_data->>'city','name',p_data->>'name','addr',p_data->>'addr',
        'kind',p_data->>'kind','point',jsonb_build_array(lat,lon)),'community') returning * into venue;
    created:=true;
  else
    if venue.hidden or (venue.origin='community' and not exists(
         select from tishe_private.reports where venue_id=venue.id and status='published'))
       or abs((venue.original#>>'{point,0}')::float8-lat)>0.003 or
       abs((venue.original#>>'{point,1}')::float8-lon)>0.003 or exists(
        select from tishe_private.reports where venue_id=venue.id and author_key=p_author
          and created_at>now()-interval '1 hour') then pending:=true; end if;
  end if;

  insert into tishe_private.reports(venue_id,author_key,request_key,submission_hash,created_place,
    noise,light,crowd,features,comment,visit_date,visit_period,conditions,status) values
    (venue.id,p_author,p_data->>'id',fingerprint,created,p_data->>'noise',lights,p_data->>'crowd',
     extras,coalesce(p_data->>'comment',''),(p_data->>'visitDate')::date,p_data->>'period',
     array(select jsonb_array_elements_text(p_data->'conditions')),case when pending then 'pending' else 'published' end);
  if pending then return jsonb_build_object('status','pending'); end if;
  if not exists(select from public.places where id=venue.id and status='published') then
    raise exception 'NO_PUBLIC_CARD';
  end if;
  return jsonb_build_object('status','published','place',venue.id,'created',created);
end;
$$;


create or replace function public.tishe_mine(p_author text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(p.id order by p.position desc),'[]'::jsonb)
  from public.places p where p.status='published' and exists(
    select from tishe_private.reports r where r.venue_id=p.id and r.created_place
      and r.status='published' and r.author_key=p_author);
$$;
revoke all on function public.tishe_mine(text),public.tishe_submit(text,jsonb) from public,anon,authenticated;
grant execute on function public.tishe_mine(text),public.tishe_submit(text,jsonb) to service_role;
revoke all on function tishe_private.refresh(text) from public,anon,authenticated;
drop trigger if exists tishe_research_changed on tishe_private.research;
create trigger tishe_research_changed after insert or update or delete on tishe_private.research
  for each row execute function tishe_private.on_report();

select tishe_private.refresh(id) from tishe_private.venues where id in
  (select venue_id from tishe_private.reports union select venue_id from tishe_private.research);
notify pgrst,'reload schema';
commit;
select count(*) as published,
  not has_function_privilege('anon','public.tishe_mine(text)','execute') as mine_private,
  exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='places') as realtime
  from public.places where status='published';
