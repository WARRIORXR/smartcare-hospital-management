/**
 * src/pages/public/PublicDisplayScreen.jsx
 * -----------------------------------------
 * Queue display for the waiting-lounge TV (/display/:doctorId or /display).
 * Shows the token being served in large type, the room to go to, the next
 * tokens in line and the time. Refreshes every 5 seconds and can announce
 * each called token by voice.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Maximize2, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import opdService from '../../services/opdService';
import hospitalService from '../../services/hospitalService';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import { formatDate, formatClock, formatRoom, humanize } from '../../utils/format';

const CLOCK = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const CONTROL =
  'flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 text-sub font-medium transition-colors';

const PublicDisplayScreen = () => {
  const { user, isAuthenticated, loading: authLoading, getDashboardPath } = useAuth();
  const { doctorId } = useParams();
  const navigate = useNavigate();

  const [activeDoctorId, setActiveDoctorId] = useState(doctorId || '');
  const [doctors, setDoctors] = useState([]);
  const [doctorsLoaded, setDoctorsLoaded] = useState(false);
  const [displayData, setDisplayData] = useState(null);
  const [displayError, setDisplayError] = useState(null);
  const [currentTime, setCurrentTime] = useState(() => CLOCK.format(new Date()));
  const [serverFallbackDate] = useState(() => new Date().toISOString());
  const [soundEnabled, setSoundEnabled] = useState(false);
  const lastAnnouncedTokenRef = useRef(null);

  const isDisplayAuthorized = Boolean(isAuthenticated && user && ['admin', 'reception'].includes(user.role));

  // Clock, every second
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(CLOCK.format(new Date())), 1000);
    return () => clearInterval(timer);
  }, []);

  // Doctors, for the clinic selector
  useEffect(() => {
    if (!isDisplayAuthorized) return undefined;
    const fetchDoctors = async () => {
      try {
        const docList = await hospitalService.getDoctors();
        setDoctors(docList);
        if (!doctorId && docList.length > 0) {
          setActiveDoctorId(docList[0].id.toString());
        }
      } catch (err) {
        console.error('Failed to load doctors list', err);
      } finally {
        setDoctorsLoaded(true);
      }
    };
    fetchDoctors();
    return undefined;
  }, [isDisplayAuthorized, doctorId]);

  // Display data, every 5 seconds
  const fetchDisplay = useCallback(async () => {
    const targetId = doctorId || activeDoctorId;
    if (!targetId || !isDisplayAuthorized) return false;

    try {
      const data = await opdService.getPublicDisplayData(targetId);
      setDisplayError(null);
      setDisplayData(data);

      // Voice announcement when the called token changes
      const currentCode = data?.now_serving?.token_code;
      if (currentCode && currentCode !== lastAnnouncedTokenRef.current) {
        lastAnnouncedTokenRef.current = currentCode;
        if (soundEnabled && 'speechSynthesis' in window) {
          const room = formatRoom(data.doctor?.room_number) || 'the clinic';
          const utterance = new SpeechSynthesisUtterance(`Token number ${currentCode}. Please proceed to ${room}.`);
          utterance.rate = 0.9;
          window.speechSynthesis.speak(utterance);
        }
      }
      return true;
    } catch (err) {
      const status = err?.response?.status;
      setDisplayData(null);
      if (status === 404 || status === 400) {
        setDisplayError(`No queue display is available for this clinic (${targetId}).`);
        return false;
      }
      setDisplayError('Could not reach the queue. Retrying…');
      return true;
    }
  }, [doctorId, activeDoctorId, isDisplayAuthorized, soundEnabled]);

  const queueUnavailableRef = useRef(false);

  // First read for the chosen clinic
  useEffect(() => {
    if (!isDisplayAuthorized) return undefined;
    let active = true;
    queueUnavailableRef.current = false;
    Promise.resolve().then(() => {
      if (!active) return;
      fetchDisplay().then((shouldPoll) => {
        if (active && !shouldPoll) queueUnavailableRef.current = true;
      });
    });
    return () => {
      active = false;
    };
  }, [isDisplayAuthorized, fetchDisplay]);

  // The board follows the queue every 5 seconds, while the screen is visible
  usePolling(() => {
    if (!queueUnavailableRef.current) return fetchDisplay();
    return undefined;
  }, 5000, isDisplayAuthorized);

  if (authLoading) return <PageLoader />;
  if (!isDisplayAuthorized) return <Navigate to="/dashboard" replace />;

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const doctor = displayData?.doctor;
  const nowServing = displayData?.now_serving;
  const nextTokens = displayData?.next_tokens || [];
  const room = formatRoom(doctor?.room_number);
  const selectedId = doctorId || activeDoctorId;

  return (
    <div className="flex flex-1 flex-col justify-between bg-[var(--color-dark-page)] text-[var(--color-dark-ink)]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-dark-hairline)] px-6 py-4 sm:px-10">
        <div>
          <h1 className="text-xl font-medium sm:text-2xl">SmartCare Hospital</h1>
          <p className="mt-0.5 text-sm text-[var(--color-dark-muted)]">
            {[doctor?.department || 'Outpatient department', doctor?.name].filter(Boolean).join(' · ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="text-right">
            <p className="text-sm text-[var(--color-dark-muted)]">Room</p>
            <p className="text-xl font-medium sm:text-2xl">{room || '—'}</p>
          </div>

          <div className="hidden border-l border-[var(--color-dark-hairline)] pl-6 text-right sm:block">
            <p className="font-mono text-2xl sm:text-3xl">{currentTime}</p>
            <p className="text-sm text-[var(--color-dark-faint)]">{displayData?.server_date || formatDate(serverFallbackDate)}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(getDashboardPath(user?.role))}
              title="Back to portal"
              className={`${CONTROL} text-[var(--color-dark-muted)] hover:text-[var(--color-dark-ink)]`}
            >
              <ArrowLeft size={16} strokeWidth={1.5} />
              Back
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Voice announcements are on' : 'Turn voice announcements on'}
              className={`${CONTROL} ${
                soundEnabled
                  ? 'bg-[var(--color-dark-ink)] text-[var(--color-dark-page)]'
                  : 'text-[var(--color-dark-muted)] hover:text-[var(--color-dark-ink)]'
              }`}
            >
              {soundEnabled ? <Volume2 size={16} strokeWidth={1.5} /> : <VolumeX size={16} strokeWidth={1.5} />}
              {soundEnabled ? 'Voice on' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Full screen for the lounge TV"
              className={`${CONTROL} text-[var(--color-dark-muted)] hover:text-[var(--color-dark-ink)]`}
            >
              <Maximize2 size={16} strokeWidth={1.5} />
              Full screen
            </button>
          </div>
        </div>
      </header>

      {doctors.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-dark-hairline)] px-6 py-2.5 sm:px-10">
          <span className="shrink-0 text-sm text-[var(--color-dark-faint)]">Clinic</span>
          {doctors.map((d) => {
            const id = d.id.toString();
            const active = selectedId === id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setActiveDoctorId(id);
                  navigate(`/display/${d.id}`);
                }}
                aria-pressed={active}
                className={`h-8 shrink-0 cursor-pointer rounded-md px-3 text-sub font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--color-dark-ink)] text-[var(--color-dark-page)]'
                    : 'text-[var(--color-dark-muted)] hover:bg-white/10 hover:text-[var(--color-dark-ink)]'
                }`}
              >
                {d.doctor_name}
                {d.room_number ? ` (${formatRoom(d.room_number)})` : ''}
              </button>
            );
          })}
        </div>
      )}

      {doctorsLoaded && !doctorId && doctors.length === 0 ? (
        <main className="flex flex-1 items-center justify-center p-8">
          <div className="w-full max-w-md rounded-2xl bg-[var(--color-dark-card)] p-8 text-center">
            <h2 className="text-xl font-medium">No clinics configured</h2>
            <p className="mt-2 text-sm text-[var(--color-dark-muted)]">Add an active doctor clinic first to show its waiting-lounge queue display.</p>
          </div>
        </main>
      ) : displayError ? (
        <main className="flex flex-1 items-center justify-center p-8">
          <div className="w-full max-w-md rounded-2xl bg-[var(--color-dark-card)] p-8 text-center">
            <h2 className="text-xl font-medium">This display is unavailable</h2>
            <p className="mt-2 text-sm text-[var(--color-dark-muted)]">{displayError}</p>
            <button
              type="button"
              onClick={() => {
                setDisplayError(null);
                navigate('/display');
              }}
              className="mt-5 inline-flex h-9 cursor-pointer items-center rounded-lg bg-[var(--color-dark-ink)] px-4 text-sub font-medium text-[var(--color-dark-page)]"
            >
              Open the default clinic display
            </button>
          </div>
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 items-stretch gap-6 p-6 sm:p-10 lg:grid-cols-12">
          {/* The token being served */}
          <section className="flex flex-col justify-between rounded-2xl border border-[var(--color-dark-hairline)] bg-[var(--color-dark-card)] p-8 sm:p-10 lg:col-span-7">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 text-base text-[var(--color-dark-muted)]">
                <span className="h-2 w-2 rounded-full bg-cobalt" aria-hidden="true" />
                Now serving
              </p>
              {nowServing && nowServing.priority && nowServing.priority !== 'normal' && (
                <span className="rounded-md border border-[var(--color-dark-hairline)] px-2 py-0.5 text-sm text-[var(--color-dark-ink)]">
                  {humanize(nowServing.priority)}
                </span>
              )}
            </div>

            {nowServing ? (
              <p className="token-code my-10 text-6xl leading-none text-[var(--color-dark-ink)] sm:text-8xl md:text-[128px]">
                {nowServing.token_code}
              </p>
            ) : (
              <div className="my-14">
                <p className="text-3xl font-medium text-[var(--color-dark-muted)] sm:text-5xl">Ready for the next patient</p>
                <p className="mt-3 text-base text-[var(--color-dark-faint)]">The next token will appear here when called</p>
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl bg-[var(--color-dark-ink)] px-6 py-4 text-[var(--color-dark-page)]">
              <span className="text-lg font-medium sm:text-xl">{nowServing && room ? `Please go to ${room}` : 'Please wait in the lounge'}</span>
              {nowServing && <ArrowRight size={18} strokeWidth={1.5} />}
            </div>
          </section>

          {/* Next tokens */}
          <section className="flex flex-col justify-between rounded-2xl border border-[var(--color-dark-hairline)] bg-[var(--color-dark-card)] p-6 sm:p-8 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--color-dark-hairline)] pb-4">
                <h2 className="text-lg font-medium">Next in line</h2>
                <span className="text-sm text-[var(--color-dark-muted)]">{displayData?.stats?.waiting_count || 0} waiting</span>
              </div>

              {nextTokens.length === 0 ? (
                <p className="py-16 text-center text-base text-[var(--color-dark-faint)]">No one else is waiting</p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {nextTokens.map((token, idx) => (
                    <li
                      key={token.id}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                        idx === 0
                          ? 'border-white/25 bg-[var(--color-dark-raised)]'
                          : 'border-[var(--color-dark-hairline)]'
                      }`}
                    >
                      <div>
                        <p className="token-code text-2xl text-[var(--color-dark-ink)]">{token.token_code}</p>
                        <p className="mt-0.5 text-sm text-[var(--color-dark-muted)]">
                          {token.time_slot ? `Slot ${formatClock(token.time_slot)}` : 'Walk-in'}
                          {token.priority && token.priority !== 'normal' ? ` · ${humanize(token.priority)}` : ''}
                        </p>
                      </div>
                      <p className="font-mono text-base text-[var(--color-dark-muted)]">
                        {token.approx_waiting_time ?? (idx + 1) * (doctor?.avg_consult_minutes || 15)} min
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="mt-6 border-t border-[var(--color-dark-hairline)] pt-4 text-sm text-[var(--color-dark-faint)]">
              Updated every 5 seconds · Patient names are not shown on this screen
            </p>
          </section>
        </main>
      )}
    </div>
  );
};

export default PublicDisplayScreen;
