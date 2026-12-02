import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import { supabase } from './supabaseClient';
import { creditSummary, equatorKilometers, type CreditEntry } from './creditLedger';
import './extraCredit.css';

const kmLabel = (km: number) => `${km.toLocaleString(undefined, { maximumFractionDigits: 3 })} km`;
const labels = { treadmill: 'Treadmill', repeat: 'Repeated segment', opening: 'Opening balance', transfer: 'Transfer' };
export function useCreditLedger() {
  const [entries, setEntries] = useState<CreditEntry[]>([]);
  const [status, setStatus] = useState('Loading Extra Credit…');
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    if (!supabase) { setStatus('Extra Credit is unavailable.'); return; }
    const all: CreditEntry[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from('extra_credit_entries')
        .select('id,kind,kilometers,occurred_on,description,destination')
        .order('occurred_on', { ascending: false }).order('id').range(offset, offset + 999);
      if (error) {
        setReady(false);
        setStatus(error.code === 'PGRST205' || error.code === '42P01'
          ? 'Extra Credit is awaiting database setup.' : 'Could not load Extra Credit. Please retry.');
        return;
      }
      all.push(...data as CreditEntry[]);
      if (data.length < 1000) break;
    }
    setEntries(all); setReady(true); setStatus('');
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const summary = useMemo(() => creditSummary(entries), [entries]);
  return { entries, status, ready, refresh, summary };
}
export type CreditLedger = ReturnType<typeof useCreditLedger>;

export function ExtraCreditCard({ ledger, owner, onOpen }: { ledger: CreditLedger; owner: boolean; onOpen: () => void }) {
  const { summary, status, ready } = ledger;
  const used = Math.min(100, summary.transferred / equatorKilometers * 100);
  const percent = Math.min(100, summary.earned / equatorKilometers * 100);
  return <section className='summary-item extra-credit-card' aria-label='Extra Credit balance'>
    <div className='credit-card-heading'><span className='summary-kicker'>Extra Credit</span><span className='credit-equator-label'>Around the equator</span></div>
    {ready ? <>
      <div className='credit-balance'><strong>{kmLabel(summary.available)}</strong><span>available for the journey</span></div>
      <div className='credit-equator-bar' role='progressbar' aria-label='Lifetime Extra Credit earned around the equator' aria-valuenow={Math.round(percent * 100) / 100} aria-valuemin={0} aria-valuemax={100}>
        <span className='credit-used-fill' style={{ width: `${used}%` }} /><span className='credit-earned-fill' style={{ width: `${Math.max(0,percent-used)}%` }} />
      </div>
      <div className='credit-totals'><span><strong>{kmLabel(summary.earned)}</strong> earned</span><span><strong>{kmLabel(summary.transferred)}</strong> transferred</span></div>
    </> : <p className='credit-status' role='status'>{status}</p>}
    <p className='credit-short-explanation'>Treadmill miles and uncredited repeat walks, reserved for non-walking sections.</p>
    <button className='credit-text-button' type='button' onClick={onOpen}>{owner ? 'Manage Extra Credit' : 'How it works & history'}</button>
  </section>;
}

export function ExtraCreditManager({ ledger, owner, onClose }: { ledger: CreditLedger; owner: boolean; onClose: () => void }) {
  const { summary, entries, ready, status, refresh } = ledger;
  const [kind, setKind] = useState<CreditEntry['kind']>('treadmill');
  const [distance, setDistance] = useState('');
  const [unit, setUnit] = useState('mi');
  const [date, setDate] = useState(() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; });
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('Voyager');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [showCount, setShowCount] = useState(15);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  const kilometers = Math.round(Number(distance) * (unit === 'mi' ? 1.609344 : 1) * 1000) / 1000;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy || !ready) return;
    if (!(kilometers > 0) || kilometers > 1000000) { setMessage('Enter a distance between 0.001 and 1,000,000 km.'); return; }
    if (kind === 'transfer' && kilometers > summary.available) { setMessage('This transfer exceeds your available balance.'); return; }
    setBusy(true); setMessage('');
    const { error } = await supabase.rpc('pfp_record_extra_credit', {
      p_kind: kind, p_kilometers: kilometers, p_occurred_on: date,
      p_description: description.trim(), p_destination: kind === 'transfer' ? destination : null, p_id: requestId,
    });
    if (error) setMessage(error.message);
    else {
      await refresh(); setDistance(''); setDescription(''); setRequestId(crypto.randomUUID());
      setMessage(kind === 'transfer' ? 'Transfer recorded. Journey progress has been updated.' : 'Distance added to Extra Credit.');
    }
    setBusy(false);
  }
  async function remove(id: string) {
    if (!supabase || busy) return;
    setBusy(true); setMessage('');
    const { error } = await supabase.rpc('pfp_remove_extra_credit', { p_id: id });
    if (error) setMessage(error.message);
    else { await refresh(); setRemoveId(null); setMessage('Entry removed and balances updated.'); }
    setBusy(false);
  }
  return createPortal(<dialog ref={dialogRef} className='credit-dialog' aria-labelledby='credit-title' onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className='credit-dialog-header'><div><span className='summary-kicker'>Distance in reserve</span><h2 id='credit-title'>Extra Credit</h2></div><button type='button' className='credit-close' disabled={busy} onClick={onClose} aria-label='Close Extra Credit'>×</button></header>
    <div className='credit-dialog-body'>
      <div className='credit-account-stats'><div><span>Available</span><strong>{ready ? kmLabel(summary.available) : '—'}</strong></div><div><span>Lifetime earned</span><strong>{ready ? kmLabel(summary.earned) : '—'}</strong></div><div><span>Transferred</span><strong>{ready ? kmLabel(summary.transferred) : '—'}</strong></div></div>
      <details className='credit-explanation' open={!owner}><summary>How Extra Credit works</summary>
      <p>Treadmill distance and repeated walking segments that don’t qualify for direct journey credit can be saved here. Transfer an equal distance to Voyager or Far Point Trail to back a non-walking section, such as kayaking or rafting. Each kilometer can be used once.</p>
      <p className='credit-map-note'><span className='credit-map-swatch' />The equatorial trail starts at Greenwich and grows eastward with earned distance. Muted amber marks credit already transferred; bright amber marks what’s available. One lap is 40,075 km.</p>
      </details>
      {!ready && <div className='credit-status'><p>{status}</p><button className='credit-button' onClick={() => void refresh()}>Retry</button></div>}
      {owner && ready && <form className='credit-form' onSubmit={save} onChange={() => { setRequestId(crypto.randomUUID()); setMessage(''); }}>
        <h3>Record distance</h3>
        <fieldset disabled={busy}>
          <label className='credit-full'>Entry type<select value={kind} onChange={e => { setKind(e.target.value as CreditEntry['kind']); setUnit(e.target.value === 'transfer' ? 'km' : 'mi'); }}><option value='treadmill'>Treadmill walk / run</option><option value='repeat'>Repeated walking segment</option><option value='opening'>Previously accrued Extra Credit</option><option value='transfer'>Transfer to a journey</option></select></label>
          <label>Distance<input type='number' inputMode='decimal' min='0.001' step='0.001' required value={distance} onChange={e => setDistance(e.target.value)} /></label>
          <label>Unit<select value={unit} onChange={e => setUnit(e.target.value)}><option value='mi'>Miles</option><option value='km'>Kilometers</option></select></label>
          <label>Date<input type='date' required value={date} onChange={e => setDate(e.target.value)} /></label>
          {kind === 'transfer' && <label>Apply to<select value={destination} onChange={e => setDestination(e.target.value)}><option>Voyager</option><option>Far Point Trail</option></select></label>}
          <label className='credit-full'>{kind === 'transfer' ? 'Non-walking section / Strava reference' : 'Notes / Strava reference'}<input required maxLength={500} value={description} placeholder={kind === 'transfer' ? 'e.g. Kayak crossing, Lake …' : 'e.g. Evening treadmill walk'} onChange={e => setDescription(e.target.value)} /></label>
        </fieldset>
        <p className='credit-form-help'>{kind === 'transfer' ? 'This subtracts from Extra Credit and adds the same distance to the selected journey. Record only sections that have not already received direct credit.' : kind === 'repeat' ? 'Enter only the uncredited portion of the walk. Repeated segments are logged manually here.' : kind === 'opening' ? 'Enter your existing reserve once, excluding distance already logged here or used on a journey.' : 'Miles are converted to kilometers automatically. Keep the activity documented in Strava.'}</p>
        <div className='credit-form-footer'><span>{kilometers > 0 && Number.isFinite(kilometers) ? `${kmLabel(kilometers)}${kind === 'transfer' ? ' from your reserve' : ' to your reserve'}` : '1 mile = 1.609344 km'}</span><button className='credit-button' disabled={busy || (kind === 'transfer' && kilometers > summary.available)} type='submit'>{busy ? 'Saving…' : kind === 'transfer' ? 'Transfer credit' : 'Log distance'}</button></div>
      </form>}
      <p role='status' className='credit-feedback'>{message}</p>
      <div className='credit-history-heading'><h3>Distance history</h3><span>{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span></div>
      {ready && entries.length === 0 && <p className='credit-empty'>{owner ? 'Log a treadmill session or bring in your existing balance.' : 'Earned distance and journey transfers will appear here.'}</p>}
      <ol className='credit-history'>{entries.slice(0,showCount).map(entry => <li key={entry.id}>
        <div><span className='credit-history-kind'>{entry.kind === 'transfer' ? `To ${entry.destination}` : labels[entry.kind]}</span><span className={entry.kind === 'transfer' ? 'credit-negative' : 'credit-positive'}>{entry.kind === 'transfer' ? '−' : '+'}{kmLabel(Number(entry.kilometers))}</span></div>
        <p>{entry.description}</p><div className='credit-history-meta'><time dateTime={entry.occurred_on}>{new Date(`${entry.occurred_on}T12:00:00`).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}</time>
        {owner && (removeId === entry.id ? <span>Remove this entry? <button disabled={busy} onClick={() => void remove(entry.id)}>Remove</button> <button disabled={busy} onClick={() => setRemoveId(null)}>Keep</button></span> : <button disabled={busy} onClick={() => setRemoveId(entry.id)}>Correct entry</button>)}</div>
      </li>)}</ol>
      {entries.length > showCount && <button className='credit-text-button' onClick={() => setShowCount(showCount + 30)}>Show more history</button>}
    </div>
  </dialog>, document.body);
}
