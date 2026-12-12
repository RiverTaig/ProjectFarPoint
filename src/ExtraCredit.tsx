import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import { supabase } from './supabaseClient';
import { creditSummary, type CreditEntry } from './creditLedger';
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
      const { data, error } = await supabase.from('extra_credit_ledger')
        .select('id,kind,kilometers,occurred_on,description,destination,automatic')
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

export function ExtraCreditLink({ ledger, journey, onOpen }: { ledger: CreditLedger; journey: 'Voyager' | 'Far Point Trail'; onOpen: () => void }) {
  return <span className='credit-journey-note'>
    {ledger.ready ? <>Includes {kmLabel(ledger.summary.destinations[journey])} of </> : null}
    <button className='credit-inline-link' type='button' aria-label={`View extra-credit for ${journey}`} aria-haspopup='dialog' onClick={onOpen}>extra-credit</button>
    {!ledger.ready && ' details'}
  </span>;
}

export function ExtraCreditManager({ ledger, owner, onClose }: { ledger: CreditLedger; owner: boolean; onClose: () => void }) {
  const { summary, entries, ready, status, refresh } = ledger;
  const treadmillKilometers = useMemo(() => entries.filter(entry => entry.kind === 'treadmill').reduce((meters, entry) => meters + Math.round(Number(entry.kilometers) * 1000), 0) / 1000, [entries]);
  const [kind, setKind] = useState<CreditEntry['kind']>('treadmill');
  const [distance, setDistance] = useState('');
  const [unit, setUnit] = useState('km');
  const [date, setDate] = useState(() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; });
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('Voyager');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [showCount, setShowCount] = useState(15);
  const [contributionPage, setContributionPage] = useState(0);
  const [contributionFilter, setContributionFilter] = useState('all');
  const contributions = useMemo(() => entries.filter(entry => {
    // Automatic repeat descriptions carry the source journey in the public ledger.
    const voyager = entry.kind === 'repeat' && entry.automatic && entry.description.endsWith('(Voyager)');
    return Number(entry.kilometers) > 0 && (contributionFilter === 'treadmill' ? entry.kind === 'treadmill'
      : contributionFilter === 'voyager' ? voyager : entry.kind === 'treadmill' || voyager);
  }), [entries, contributionFilter]);
  const contributionPages = Math.max(1, Math.ceil(contributions.length / 15));
  const currentContributionPage = Math.min(contributionPage, contributionPages - 1);
  const contributionStart = currentContributionPage * 15;
  const contributionListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (contributionListRef.current) contributionListRef.current.scrollTop = 0;
  }, [currentContributionPage, contributionFilter]);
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
      <div className='credit-account-stats'>
        <div><span>Available</span><strong>{ready ? kmLabel(summary.available) : '—'}</strong></div>
        <div><span>Lifetime earned</span><strong>{ready ? kmLabel(summary.earned) : '—'}</strong></div>
        <div><span>Transferred</span><strong>{ready ? kmLabel(summary.transferred) : '—'}</strong></div>
        <div><span>Treadmill logged</span><strong>{ready ? kmLabel(treadmillKilometers) : '—'}</strong></div>
        <div><span>Allocated to Voyager</span><strong>{ready ? kmLabel(summary.destinations.Voyager) : '—'}</strong></div>
        <div><span>Allocated to Far Point Trail</span><strong>{ready ? kmLabel(summary.destinations['Far Point Trail']) : '—'}</strong></div>
      </div>
      <details className='credit-explanation' open={!owner}><summary>How Extra Credit works</summary>
      <p>Extra Credit is walking, hiking, running, or snowshoeing distance held in reserve for the journey. It comes from treadmill sessions and repeated route segments that do not qualify for additional progress on Voyager or the Far Point Trail.</p>
      <p>A repeated segment is a stretch of trail or road covered on an earlier activity. On Voyager, that stretch can earn journey credit again in a different season. On the Far Point Trail, it earns journey credit only once. When a repeat does not qualify, its distance becomes Extra Credit instead.</p>
      <figure className='credit-repeat-example'>
        <figcaption>A repeated segment, illustrated</figcaption>
        <div className='credit-example-route'>
          <span>Earlier walk: A to B · 2 km</span>
          <svg viewBox='0 0 360 52' role='img' aria-label='An earlier walk covers the 2 kilometer stretch from A to B.'>
            <path d='M12 14 H146' stroke='#939eac' strokeWidth='6' fill='none' />
            <g fill='#939eac'><circle cx='12' cy='14' r='5' /><circle cx='146' cy='14' r='5' /></g>
            <g fill='currentColor' fontSize='16'><text x='12' y='44' textAnchor='middle'>A</text><text x='146' y='44' textAnchor='middle'>B</text></g>
          </svg>
        </div>
        <div className='credit-example-route'>
          <span>Later walk: A to B to C · 5 km</span>
          <svg viewBox='0 0 360 52' role='img' aria-label='A later 5 kilometer walk repeats A to B for 2 kilometers, then continues on a new segment from B to C for 3 kilometers.'>
            <path d='M12 14 H146' stroke='#f6b750' strokeWidth='6' fill='none' />
            <path d='M146 14 H348' stroke='#33c6ff' strokeWidth='6' fill='none' />
            <g fill='#f6b750'><circle cx='12' cy='14' r='5' /><circle cx='146' cy='14' r='5' /></g>
            <circle cx='348' cy='14' r='5' fill='#33c6ff' />
            <g fill='currentColor' fontSize='16'><text x='12' y='44' textAnchor='middle'>A</text><text x='146' y='44' textAnchor='middle'>B</text><text x='348' y='44' textAnchor='middle'>C</text></g>
          </svg>
        </div>
        <div className='credit-example-key'><span><i className='credit-repeat-swatch' />2 km repeated → Extra Credit</span><span><i className='credit-new-swatch' />3 km new → journey progress</span></div>
        <p>Here, A to B has already earned credit under the journey’s rules. The later walk adds 3 km to journey progress and saves the repeated 2 km as Extra Credit. </p>
      </figure>
      <p>The reserve supports sections of Voyager or the Far Point Trail where the activity was kayaking, rafting, skiing, or cycling. Each kilometer allocated to a journey uses one kilometer of Extra Credit. Allocations may exceed the current reserve; future earnings repay the deficit. The balance is earned distance minus allocations. A negative balance is an advance that future treadmill distance or other earned credit will repay.</p>
      <p className='credit-map-note'><span className='credit-map-swatch' />The equatorial progress trail starts on the equator at 0 degrees longitude and grows eastward with earned distance. Muted amber marks credit already transferred; bright amber marks what’s available. One lap is 40,075 km.</p>
      </details>
      {ready && <details className='credit-contributions credit-explanation'>
        <summary>Extra Credit contributions</summary>
        <p className='credit-form-help'>Voyager activities that earned repeat credit and logged treadmill sessions, newest first. Distances show only the Extra Credit earned. Opening balances, transfers, and Far Point Trail repeats are not listed here.</p>
        <label className='credit-contribution-filter'>Show contributions
          <select value={contributionFilter} onChange={event => { setContributionFilter(event.target.value); setContributionPage(0); }}>
            <option value='all'>Voyager & treadmill</option><option value='voyager'>Voyager activities</option><option value='treadmill'>Treadmill sessions</option>
          </select>
        </label>
        {contributions.length ? <>
          <div ref={contributionListRef} className='credit-contribution-list' tabIndex={0} role='region' aria-label='Extra Credit contribution list'>
            <ol className='credit-history' start={contributionStart + 1}>
              {contributions.slice(contributionStart, contributionStart + 15).map(entry => <li key={entry.id}>
                <div><span className='credit-history-kind'>{entry.kind === 'treadmill' ? 'Treadmill' : 'Voyager · repeated distance'}</span><span className='credit-positive'>+{kmLabel(Number(entry.kilometers))}</span></div>
                <p>{entry.kind === 'repeat' ? entry.description.replace(/ - uncredited repeat distance \(Voyager\)$/, '') : entry.description}</p>
                <div className='credit-history-meta'><time dateTime={entry.occurred_on}>{new Date(`${entry.occurred_on}T12:00:00`).toLocaleDateString(undefined, { year:'numeric', month:'short', day:'numeric' })}</time></div>
              </li>)}
            </ol>
          </div>
          <nav className='credit-contribution-pages' aria-label='Contribution pages'>
            <button type='button' className='credit-button' disabled={currentContributionPage === 0} onClick={() => setContributionPage(currentContributionPage - 1)}>Previous</button>
            <span role='status'>{contributionStart + 1}–{Math.min(contributionStart + 15, contributions.length)} of {contributions.length.toLocaleString()}</span>
            <button type='button' className='credit-button' disabled={currentContributionPage + 1 >= contributionPages} onClick={() => setContributionPage(currentContributionPage + 1)}>Next</button>
          </nav>
        </> : <p className='credit-empty'>No {contributionFilter === 'all' ? 'Voyager or treadmill contributions' : contributionFilter === 'voyager' ? 'Voyager contributions' : 'treadmill sessions'} recorded yet.</p>}
      </details>}
      {!ready && <div className='credit-status'><p>{status}</p><button className='credit-button' onClick={() => void refresh()}>Retry</button></div>}
      {owner && ready && <form className='credit-form' onSubmit={save} onChange={() => { setRequestId(crypto.randomUUID()); setMessage(''); }}>
        <h3>Record distance</h3>
        <fieldset disabled={busy}>
          <label className='credit-full'>Entry type<select value={kind} onChange={e => { setKind(e.target.value as CreditEntry['kind']); setUnit('km'); }}><option value='treadmill'>Treadmill walk / run</option><option value='opening'>Previously accrued Extra Credit</option><option value='transfer'>Transfer to a journey</option></select></label>
          <label>Distance<input type='number' inputMode='decimal' min='0.001' step='0.001' required value={distance} onChange={e => setDistance(e.target.value)} /></label>
          <label>Unit<select value={unit} onChange={e => setUnit(e.target.value)}><option value='km'>Kilometers</option><option value='mi'>Miles</option></select></label>
          <label>Date<input type='date' required value={date} onChange={e => setDate(e.target.value)} /></label>
          {kind === 'transfer' && <label>Apply to<select value={destination} onChange={e => setDestination(e.target.value)}><option>Voyager</option><option>Far Point Trail</option></select></label>}
          <label className='credit-full'>{kind === 'transfer' ? 'Non-walking section / Strava reference' : 'Notes / Strava reference'}<input required maxLength={500} value={description} placeholder={kind === 'transfer' ? 'e.g. Kayak crossing, Lake …' : 'e.g. Evening treadmill walk'} onChange={e => setDescription(e.target.value)} /></label>
        </fieldset>
        <p className='credit-form-help'>{kind === 'transfer' ? 'This subtracts from Extra Credit and adds the same distance to the selected journey. A negative balance is allowed. Record only sections that have not already received direct credit.' : kind === 'repeat' ? 'Imported repeat distance is included automatically. Do not log it again.' : kind === 'opening' ? 'Only enter reserves not represented by imported activities, existing entries, or prior journey credit.' : 'Miles are converted to kilometers automatically. Keep the activity documented in Strava.'}</p>
        <div className='credit-form-footer'><span>{kilometers > 0 && Number.isFinite(kilometers) ? `${kmLabel(kilometers)}${kind === 'transfer' ? ' from your reserve' : ' to your reserve'}` : '1 mile = 1.609344 km'}</span><button className='credit-button' disabled={busy} type='submit'>{busy ? 'Saving…' : kind === 'transfer' ? 'Transfer credit' : 'Log distance'}</button></div>
      </form>}
      <p role='status' className='credit-feedback'>{message}</p>
      {owner && ready && <details className='credit-owner-entries'><summary>Manage recorded entries</summary>
      <p className='credit-form-help'>Your manual entries only. Automatic repeat credit and activity transfers follow their source activity.</p>
      <ol className='credit-history'>{entries.filter(entry => !entry.automatic).slice(0,showCount).map(entry => <li key={entry.id}>
        <div><span className='credit-history-kind'>{entry.kind === 'transfer' ? `To ${entry.destination}` : labels[entry.kind]}</span><span className={entry.kind === 'transfer' ? 'credit-negative' : 'credit-positive'}>{entry.kind === 'transfer' ? '−' : '+'}{kmLabel(Number(entry.kilometers))}</span></div>
        <p>{entry.description}</p><div className='credit-history-meta'><time dateTime={entry.occurred_on}>{new Date(`${entry.occurred_on}T12:00:00`).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}</time>
        {entry.automatic && <span>Automatic · from activity</span>}
        {owner && !entry.automatic && (removeId === entry.id ? <span>Remove this entry? <button disabled={busy} onClick={() => void remove(entry.id)}>Remove</button> <button disabled={busy} onClick={() => setRemoveId(null)}>Keep</button></span> : <button disabled={busy} onClick={() => setRemoveId(entry.id)}>Correct entry</button>)}</div>
      </li>)}</ol>
      {entries.filter(entry => !entry.automatic).length > showCount && <button className='credit-text-button' onClick={() => setShowCount(showCount + 30)}>Show more entries</button>}
      </details>}
    </div>
  </dialog>, document.body);
}
