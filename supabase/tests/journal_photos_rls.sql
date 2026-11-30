-- Database-side policy checks only. Use the Storage API for real files.
begin;

set local role authenticated;
set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';

insert into storage.objects (bucket_id, name)
values ('journal-photos', 'f00d0000-0000-4000-8000-000000000001/2099-01-01/f00d0000-0000-4000-8000-000000000003.jpg');

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000002';

do $$
declare
  other_photo constant text := 'f00d0000-0000-4000-8000-000000000001/2099-01-01/f00d0000-0000-4000-8000-000000000003.jpg';
begin
  if exists (select 1 from storage.objects where bucket_id = 'journal-photos' and name = other_photo) then
    raise exception 'Another account can see the object';
  end if;
  delete from storage.objects where bucket_id = 'journal-photos' and name = other_photo;
  if found then raise exception 'Another account can delete the object'; end if;
  begin
    insert into storage.objects (bucket_id, name)
    values ('journal-photos', replace(other_photo, '2099-01-01', '2099-01-02'));
    raise exception 'Another account can upload to the owner folder';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';

do $$
begin
  if not public.valid_journal_photos(
    '[{"id":"f00d0000-0000-4000-8000-000000000003","width":320,"height":240}]'
  ) or public.valid_journal_photos('[{"id":"../other.jpg","width":320,"height":240}]') then
    raise exception 'Photo metadata validation failed';
  end if;
  delete from storage.objects where bucket_id = 'journal-photos'
    and name = 'f00d0000-0000-4000-8000-000000000001/2099-01-01/f00d0000-0000-4000-8000-000000000003.jpg';
  if not found then raise exception 'Owner cannot read and delete the object'; end if;
end;
$$;

rollback;
