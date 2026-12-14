import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase';
export const dynamic = 'force-dynamic';
const route = '/admin/workforce/specialists/expertise';
const skills = ['project_management','manuscript_assessment','developmental_editing','copyediting','proofreading','interior_formatting','cover_design','ebook_conversion','audiobook_production','quality_control','publishing_assistance','isbn_guidance','amazon_kdp_setup','ingramspark_setup','wide_distribution','book_marketing','community_outreach','author_branding','author_website','ai_marketing_automation','campaign_management','publishing_consultation','custom_service_delivery'];
const levels = ['foundation','intermediate','advanced','expert'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const label = (s:string) => s.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
async function management() {
  const {db,user} = await currentUser();
  if (!user) redirect('/login');
  const {data,error} = await db.from('profiles').select('role').eq('id',user.id).single();
  if (error || !data || !['admin','manager'].includes(data.role)) redirect('/dashboard');
  return db;
}
async function saveExpertise(form:FormData) {
  'use server';
  const db = await management();
  const id = String(form.get('specialist_id') ?? '');
  const skill = String(form.get('skill') ?? '');
  const level = String(form.get('level') ?? '');
  const version = String(form.get('version') ?? '');
  const active = String(form.get('active') ?? '');
  if (!uuid.test(id)) redirect(route+'?result=invalid');
  const target = route+'?specialist='+encodeURIComponent(id)+'&result=';
  if (!skills.includes(skill) || !levels.includes(level) || !['true','false'].includes(active) || (version && !Number.isFinite(Date.parse(version))) || (!version && active==='false')) redirect(target+'invalid');
  const {error} = await db.rpc('save_specialist_expertise', {p_specialist_id:id,p_skill_code:skill,p_expected_updated_at:version || null,p_proficiency_level:level,p_is_active:active==='true'});
  redirect(target+(error ? (['PT409','40001','40P01'].includes(error.code) ? 'conflict':'rejected'):'saved'));
}
export default async function ExpertisePage({searchParams}:{searchParams:Promise<{specialist?:string;result?:string}>}) {
  const db = await management();
  const params = await searchParams;
  const staff = await db.from('profiles').select('id,full_name').eq('role','specialist').order('id').limit(100);
  const id = typeof params.specialist==='string' && uuid.test(params.specialist) ? params.specialist : '';
  const selected = id ? await db.from('profiles').select('id,full_name').eq('role','specialist').eq('id',id).maybeSingle() : null;
  const expertise = selected?.data && !selected.error ? await db.from('specialist_expertise').select('skill_code,proficiency_level,is_active,verified_at,verified_by,updated_at').eq('specialist_id',id).limit(100) : null;
  const messages:Record<string,string> = {saved:'Expertise configuration saved.',conflict:'Configuration changed. Review the latest record before saving again.',invalid:'Invalid configuration.',rejected:'Configuration was not saved. Check the selected values and specialist eligibility.'};
  return <main className="max-w-7xl mx-auto px-5 py-16">
    <p className="eyebrow">LEGAVORA OPERATIONS</p><h1 className="heading text-4xl mt-3">Specialist Expertise Management</h1>
    <p className="mt-3 text-slate-600">Record verified professional skills and proficiency. Changes affect future eligibility assessments but do not automatically reassign existing work.</p>
    <nav className="flex flex-wrap gap-4 mt-6"><Link className="btn" href="/admin/workforce">Workforce Monitoring</Link><Link className="btn" href="/admin/workforce/specialists">Capacity Management</Link></nav>
    {params.result && Object.prototype.hasOwnProperty.call(messages,params.result) && <p role="status" className="panel mt-5">{messages[params.result]}</p>}
    {staff.error ? <p role="alert" className="panel mt-6">Unable to load specialist directory.</p> : <form method="get" className="panel mt-6 flex flex-wrap items-end gap-4"><label className="grid gap-2">Select specialist<select name="specialist" required className="border rounded p-2" defaultValue={id}><option value="">Choose a specialist</option>{selected?.data && !(staff.data ?? []).some(s=>s.id===id) && <option value={id}>{selected.data.full_name || id}</option>}{(staff.data ?? []).map(s=><option key={s.id} value={s.id}>{s.full_name || s.id}</option>)}</select></label><button className="btn" type="submit">Load expertise</button><p className="text-sm text-slate-500">Directory shows up to 100 specialists.</p></form>}
    {id && (!selected?.data || selected.error || !expertise || expertise.error || (expertise.data ?? []).length>=100) ? <p role="alert" className="panel mt-6">Specialist or expertise records unavailable. Editing disabled.</p> : selected?.data && expertise ? <section className="mt-8"><h2 className="heading text-3xl">{selected.data.full_name || id}</h2><p className="mt-3 text-sm text-slate-600">{(expertise.data ?? []).filter(x=>x.is_active).length} active skills. Only record proficiency you have verified. Deactivation retains the historical configuration.</p><div className="grid gap-4 mt-5 md:grid-cols-2">{skills.map(skill=>{
      const e=(expertise.data ?? []).find(x=>x.skill_code===skill);
      return <article key={skill} className="panel"><h3 className="font-semibold">{label(skill)}</h3><p className="text-sm mt-2">{e ? (e.is_active?'Active':'Inactive')+' · '+label(e.proficiency_level) : 'Not configured'}</p>{e && <p className="text-xs text-slate-500 mt-2">Last verified: {e.verified_at} · Verifier: {e.verified_by}</p>}
      <form action={saveExpertise} className="grid gap-3 mt-4"><input type="hidden" name="specialist_id" value={id}/><input type="hidden" name="skill" value={skill}/><input type="hidden" name="version" value={e?.updated_at ?? ''}/><label className="grid gap-1">Proficiency<select name="level" required className="border rounded p-2" defaultValue={e?.proficiency_level ?? ''}><option value="" disabled>Select verified level</option>{levels.map(l=><option key={l} value={l}>{label(l)}</option>)}</select></label><label className="grid gap-1">Status<select name="active" className="border rounded p-2" defaultValue={e?.is_active===false?'false':'true'}><option value="true">Active</option>{e && <option value="false">Inactive</option>}</select></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" required/>I confirm this configuration is appropriate for this specialist.</label><div><button className="btn" type="submit">Save expertise</button></div></form></article>;
    })}</div></section>:null}
  </main>;
}
