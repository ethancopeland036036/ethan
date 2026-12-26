import { useState } from 'react';
import { db, ok, type Category, type Identity } from './api';
import { Check, Dialog, Field, Loaded, Num, useLoad, useSave } from './ui';

const PAGE = 50;
const categories = async () => (await ok(db.from('categories').select('*').order('sort'))) as Category[];
const leaf = (c: Category) => c.includes.length === 0;
const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

export function People() {
  const cats = useLoad(categories);
  const [find, setFind] = useState(''), [cat, setCat] = useState(''), [level, setLevel] = useState(''), [page, setPage] = useState(0), [edit, setEdit] = useState<Identity | null>(null);
  const q = useLoad(async () => {
    let r = db.from('identities').select(`*, identity_categories${cat ? '!inner' : ''}(category_id)`, { count: 'exact' }).order('name').range(page * PAGE, page * PAGE + PAGE - 1);
    if (find.trim()) r = r.ilike('name', `%${find.trim().replace(/[%_\\]/g, '\\$&')}%`);
    if (cat) r = r.eq('identity_categories.category_id', cat);
    if (level) r = r.eq('difficulty', level);
    const { data, error, count } = await r;
    if (error) throw new Error(error.message);
    return { list: data as unknown as Identity[], count: count ?? 0 };
  }, [find, cat, level, page]);
  // A category filter returns only the matching link, so the full record is read before editing.
  const open = async (id: string) => setEdit((await ok(db.from('identities').select('*, identity_categories(category_id)').eq('id', id).single())) as unknown as Identity);
  return <><div className="head"><h1>People and characters</h1><button className="primary" onClick={() => setEdit({ id: '', name: '', difficulty: 'medium', decades: [], hint: '', image_url: null, image_credit: null, active: true, identity_categories: [] })}>Add</button></div>
    <div className="grid"><Field label="Name"><input type="search" value={find} onChange={(e) => { setFind(e.target.value); setPage(0); }} /></Field>
      <Field label="Category"><select value={cat} onChange={(e) => { setCat(e.target.value); setPage(0); }}><option value="">All</option>{cats.data?.filter(leaf).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
      <Field label="Difficulty"><select value={level} onChange={(e) => { setLevel(e.target.value); setPage(0); }}><option value="">All</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Field></div>
    <Loaded q={q}>{({ list, count }) => <><p className="muted">{count.toLocaleString()} found</p><div className="scroll"><table><thead><tr><th>Name</th><th>Hint</th><th>Difficulty</th><th>In the game</th><th><span className="sr">Edit</span></th></tr></thead>
      <tbody>{list.map((p) => <tr key={p.id}><td><strong>{p.name}</strong></td><td>{p.hint}</td><td>{p.difficulty}</td><td>{p.active ? 'Yes' : 'Hidden'}</td><td className="actions"><button onClick={() => void open(p.id)}>Edit</button></td></tr>)}</tbody></table></div>
      <div className="line"><button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {Math.max(1, Math.ceil(count / PAGE))}</span><button disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Next</button></div></>}</Loaded>
    {edit && cats.data ? <PersonForm start={edit} cats={cats.data.filter(leaf)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void q.load(); }} /> : null}</>;
}

function PersonForm({ start, cats, onClose, onSaved }: { start: Identity; cats: Category[]; onClose: () => void; onSaved: () => void }) {
  const [p, set] = useState(start), [mine, setMine] = useState(start.identity_categories.map((x) => x.category_id));
  const { save, busy } = useSave();
  const up = (x: Partial<Identity>) => set({ ...p, ...x });
  const submit = () => save(async () => {
    const name = p.name.trim();
    if (!name) throw new Error('Enter a name.');
    if (!mine.length) throw new Error('Choose at least one category.');
    if (p.image_url && !p.image_credit?.trim()) throw new Error('A picture needs a credit.');
    const { identity_categories: _links, ...row } = p;
    const id = p.id || slug(name);
    const body = { id, name, difficulty: row.difficulty, decades: row.decades, hint: row.hint.trim(), image_url: row.image_url || null, image_credit: row.image_url ? row.image_credit!.trim() : null, active: row.active };
    await ok(p.id ? db.from('identities').update(body).eq('id', id) : db.from('identities').insert(body));
    const had = start.identity_categories.map((x) => x.category_id), add = mine.filter((c) => !had.includes(c)), gone = had.filter((c) => !mine.includes(c));
    if (add.length) await ok(db.from('identity_categories').insert(add.map((category_id) => ({ identity_id: id, category_id }))));
    if (gone.length) await ok(db.from('identity_categories').delete().eq('identity_id', id).in('category_id', gone));
    onSaved();
  });
  return <Dialog title={start.id ? start.name : 'Add a person or character'} onClose={onClose}>
    <div className="grid"><Field label="Name"><input value={p.name} maxLength={60} onChange={(e) => up({ name: e.target.value })} /></Field>
      <Field label="Difficulty"><select value={p.difficulty} onChange={(e) => up({ difficulty: e.target.value as Identity['difficulty'] })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Field></div>
    <Field label="Hint" help="One neutral, factual line."><input value={p.hint} maxLength={160} onChange={(e) => up({ hint: e.target.value })} /></Field>
    <Field label="Decades" help="For example 1990, 2000"><input defaultValue={p.decades.join(', ')} onBlur={(e) => up({ decades: e.target.value.split(/[\s,]+/).map(Number).filter((n) => n % 10 === 0 && n > 0 && n < 2100) })} /></Field>
    <fieldset><legend>Categories</legend><div className="grid tight">{cats.map((c) => <Check key={c.id} label={c.label} value={mine.includes(c.id)} onChange={(v) => setMine(v ? [...mine, c.id] : mine.filter((x) => x !== c.id))} />)}</div></fieldset>
    <Field label="Picture address (optional)" help="Only pictures you hold a license for, such as Creative Commons."><input type="url" placeholder="https://" value={p.image_url ?? ''} onChange={(e) => up({ image_url: e.target.value })} /></Field>
    {p.image_url ? <Field label="Picture credit" help="Shown with the picture: author and license."><input value={p.image_credit ?? ''} maxLength={160} onChange={(e) => up({ image_credit: e.target.value })} /></Field> : null}
    <Check label="In the game" help="Untick to hide without deleting." value={p.active} onChange={(active) => up({ active })} />
    <button className="primary" disabled={busy} onClick={submit}>Save</button>
  </Dialog>;
}

export function Categories() {
  const q = useLoad(categories);
  const { save, busy } = useSave();
  const [edit, setEdit] = useState<Category | null>(null);
  const isNew = edit && !q.data?.some((c) => c.id === edit.id);
  return <><div className="head"><h1>Categories</h1><button className="primary" onClick={() => setEdit({ id: '', label: '', grp: '', sort: (q.data?.length ?? 0) * 10, includes: [], active: true })}>Add</button></div>
    <Loaded q={q}>{(list) => <div className="scroll"><table><thead><tr><th>Category</th><th>Group</th><th>Contains</th><th>Shown</th><th><span className="sr">Edit</span></th></tr></thead><tbody>{list.map((c) => <tr key={c.id}><td><strong>{c.label}</strong></td><td>{c.grp}</td><td>{leaf(c) ? '' : `${c.includes.length} categories`}</td>
      <td><input type="checkbox" aria-label={`Show ${c.label}`} checked={c.active} disabled={busy} onChange={(e) => { const active = e.target.checked; void save(async () => { await ok(db.from('categories').update({ active }).eq('id', c.id)); await q.load(); }, active ? 'Shown' : 'Hidden'); }} /></td><td className="actions"><button onClick={() => setEdit(c)}>Edit</button></td></tr>)}</tbody></table></div>}</Loaded>
    {edit ? <Dialog title={edit.label || 'Add a category'} onClose={() => setEdit(null)}>
      <Field label="Name"><input value={edit.label} maxLength={60} onChange={(e) => setEdit({ ...edit, label: e.target.value })} /></Field><Field label="Group" help="Categories in the same group appear together."><input value={edit.grp} maxLength={60} list="groups" onChange={(e) => setEdit({ ...edit, grp: e.target.value })} /></Field>
      <datalist id="groups">{[...new Set(q.data?.map((c) => c.grp))].map((g) => <option key={g} value={g} />)}</datalist><Num label="Position" value={edit.sort} min={0} max={10000} onChange={(sort) => setEdit({ ...edit, sort })} />
      <button className="primary" disabled={busy} onClick={() => save(async () => { if (!edit.label.trim() || !edit.grp.trim()) throw new Error('Enter a name and a group.'); const row = { ...edit, id: edit.id || slug(edit.label).replace(/-/g, '_').slice(0, 40) }; await ok(isNew ? db.from('categories').insert(row) : db.from('categories').update(row).eq('id', edit.id)); setEdit(null); await q.load(); })}>Save</button></Dialog> : null}</>;
}
