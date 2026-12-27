\pset tuples_only on
-- Ce qu'un visiteur, ou une app abîmée, peut envoyer à un sondage : rien de
-- tout cela ne doit casser l'app des autres, ni figer le sondage. Et ce que
-- l'adresse de l'agenda laisse lire : des jours, jamais de quoi modifier.
do $$
declare
  v_key text; v_secret text := 'secret-de-gui-0123456789abcdef'; v_doc jsonb; v_id text := 'v_abimes_12345678';
  v_list text := 'l_courses_12345678'; v_token text; v_agenda jsonb; v_one jsonb;
  v_now numeric := extract(epoch from now()) * 1000;
begin
  select cle into v_key from public.marque_points_new_group('Mifa');
  perform public.marque_points_put(v_id, jsonb_build_object(
    'kind','poll','id',v_id,'question','Quel soir ?','closedAt',null,'date','2027-02-06','at','20:00',
    'options', '[{"id":"o1","text":"vendredi"}]'::jsonb,
    'people', '[{"id":"w1","name":"Gui"}]'::jsonb,
    'votes', '{"w1|o1":{"v":"yes","at":1}}'::jsonb,
    'comments', '{"m1":{"on":"","n":"Gui","t":"secret de famille","made":1,"at":1}}'::jsonb,
    'peopleAt', 1, 'updatedAt', 1), v_key, v_secret);

  -- 1. des personnes et des cases mal formées sont ignorées
  perform public.marque_points_put(v_id, jsonb_build_object('kind','poll','id',v_id,
    'people', '[null, 3, {"id":"w9"}, {"name":"Sans id"}, {"id":"w2","name":"Paul"}]'::jsonb,
    'votes', '{"w1|o1":null,"w2|o1":{"v":"yes","at":2},"w3|o1":null,"w4|o1":"oui"}'::jsonb,
    'reacts', '{"x|gui":null}'::jsonb,
    'peopleAt', 2, 'updatedAt', 2), null, null);
  v_doc := public.marque_points_get(v_id);
  if v_doc->'people' = '[{"id":"w1","name":"Gui"},{"id":"w2","name":"Paul"}]'::jsonb then
    raise notice 'OK 1 : seules les vraies personnes s''ajoutent';
  else raise notice 'ÉCHEC 1 : %', v_doc->'people'; end if;
  if v_doc->'votes' = '{"w1|o1":{"v":"yes","at":1},"w2|o1":{"v":"yes","at":2}}'::jsonb and v_doc->'reacts' = '{}'::jsonb then
    raise notice 'OK 2 : seules les vraies cases se fondent';
  else raise notice 'ÉCHEC 2 : % %', v_doc->'votes', v_doc->'reacts'; end if;

  -- 3. une heure venue du futur ne fige pas le sondage
  perform public.marque_points_put(v_id, jsonb_build_object('kind','poll','id',v_id,
    'people', '[]'::jsonb, 'votes', '{}'::jsonb, 'peopleAt', 9e200, 'updatedAt', 9e200), null, null);
  v_doc := public.marque_points_get(v_id);
  if (v_doc->>'updatedAt')::numeric < v_now + 2 * 86400000 and (v_doc->>'peopleAt')::numeric < v_now + 2 * 86400000 then
    raise notice 'OK 3 : une heure du futur est ramenée à aujourd''hui';
  else raise notice 'ÉCHEC 3 : % %', v_doc->'updatedAt', v_doc->'peopleAt'; end if;

  -- 4. sur un événement clos aussi
  perform public.marque_points_put(v_id, v_doc || '{"closedAt":5,"fixed":true}'::jsonb, v_key, v_secret);
  perform public.marque_points_put(v_id, jsonb_build_object('kind','poll','id',v_id,
    'people', '[{"id":"w8"}, null, {"id":"w3","name":"Léa"}]'::jsonb, 'peopleAt', 9e200, 'updatedAt', 9e200), null, null);
  v_doc := public.marque_points_get(v_id);
  if jsonb_array_length(v_doc->'people') = 3 and v_doc->'people'->2->>'name' = 'Léa'
     and (v_doc->>'updatedAt')::numeric < v_now + 2 * 86400000 and (v_doc->>'peopleAt')::numeric < v_now + 2 * 86400000 then
    raise notice 'OK 4 : pareil sur un événement clos';
  else raise notice 'ÉCHEC 4 : %', v_doc; end if;

  -- L'agenda : une liste avec un jour, et l'événement.
  perform public.marque_points_put(v_list, jsonb_build_object('kind','list','id',v_list,'name','Courses',
    'people', '[{"id":"w1","name":"Gui"}]'::jsonb,
    'items', '[{"id":"i1","text":"Pain","due":"2027-02-05","done":false,"who":"w1","updatedAt":3},{"id":"i2","text":"Cadeau surprise","due":null,"done":false}]'::jsonb,
    'updatedAt', 3), v_key);
  v_token := public.marque_points_calendar(v_key)->>'token';
  v_agenda := public.marque_points_agenda(v_token);
  if v_agenda::text not like '%' || v_id || '%' and v_agenda::text not like '%' || v_list || '%' then
    raise notice 'OK 5 : l''adresse de l''agenda ne donne aucun identifiant, donc aucun droit d''écrire';
  else raise notice 'ÉCHEC 5 : %', v_agenda; end if;
  if v_agenda::text not like '%secret de famille%' and v_agenda::text not like '%surprise%' and v_agenda::text not like '%votes%' then
    raise notice 'OK 6 : ni les mots, ni les votes, ni les lignes sans jour';
  else raise notice 'ÉCHEC 6 : %', v_agenda; end if;
  select d into v_one from jsonb_array_elements(v_agenda->'docs') d where d->>'kind' = 'poll';
  if jsonb_array_length(v_agenda->'docs') = 2 and v_one->>'date' = '2027-02-06' and v_one->>'at' = '20:00'
     and v_one->>'question' = 'Quel soir ?' and jsonb_array_length(v_one->'people') = 3 and length(v_one->>'id') = 32 then
    raise notice 'OK 7 : ce qu''il faut pour écrire l''agenda y est';
  else raise notice 'ÉCHEC 7 : %', v_agenda; end if;
end $$;
