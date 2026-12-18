import { useState } from 'react';
import { CloudOff, RefreshCw, Trash2, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { api, setCSRF, type User } from '../api';
import { clearOfflineMessage, removeQueuedItem, syncQueue, useOfflineStatus } from './sync';
import './offline.css';

export default function OfflineBanner({ user }: { user: User }) {
  const { online, syncing, items, needsLogin, lastMessage } = useOfflineStatus();
  const [expanded, setExpanded] = useState(false);
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  if (online && items.length === 0 && !syncing && !lastMessage) return null;

  async function reloginAndSync(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError('');
    try {
      const r = await api<{ user: User; csrf: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: user.username, password }),
      });
      setCSRF(r.csrf);
      setPassword('');
      await syncQueue();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoginBusy(false);
    }
  }

  return (
    <div className={'offline-bar ' + (!online ? 'is-offline' : items.length > 0 ? 'has-queue' : 'is-synced')} role="status">
      <div className="offline-bar-main">
        <div className="offline-bar-info">
          {!online ? (
            <CloudOff size={18} />
          ) : items.length > 0 ? (
            <AlertTriangle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <div>
            <strong>
              {!online
                ? 'Mode Offline'
                : syncing
                  ? 'Menyinkronkan data ke server...'
                  : items.length > 0
                    ? `${items.length} data offline menunggu sinkronisasi`
                    : 'Sinkronisasi selesai'}
            </strong>
            <span>
              {!online
                ? items.length > 0
                  ? `${items.length} data tersimpan di HP. Akan otomatis terkirim saat sinyal kembali.`
                  : 'Pengukuran Gardu & Input Beban Harian tetap bisa diisi dan disimpan di HP.'
                : lastMessage || 'Klik Sinkronkan untuk mengirim antrean ke server.'}
            </span>
          </div>
        </div>
        <div className="offline-bar-actions">
          {online && items.length > 0 && !needsLogin && (
            <button className="btn primary sm" disabled={syncing} onClick={() => void syncQueue()}>
              <RefreshCw size={14} className={syncing ? 'spin' : ''} /> {syncing ? 'Mengirim...' : 'Sinkronkan'}
            </button>
          )}
          {items.length > 0 && (
            <button className="btn secondary sm" onClick={() => setExpanded((v) => !v)}>
              Antrean ({items.length}) {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
          {online && items.length === 0 && lastMessage && (
            <button className="btn secondary sm" onClick={() => void clearOfflineMessage()}>
              Tutup
            </button>
          )}
        </div>
      </div>

      {online && needsLogin && items.length > 0 && (
        <form className="offline-relogin" onSubmit={reloginAndSync}>
          <span>Sesi login habis saat offline. Masukkan password untuk <b>{user.username}</b> agar antrean terkirim:</span>
          <div className="offline-relogin-row">
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button className="btn primary sm" disabled={loginBusy}>
              {loginBusy ? 'Masuk...' : 'Login & Sinkronkan'}
            </button>
          </div>
          {loginError && <small className="offline-err">{loginError}</small>}
        </form>
      )}

      {expanded && items.length > 0 && (
        <ul className="offline-queue-list">
          {items.map((item) => (
            <li key={item.id} className={item.conflict ? 'is-conflict' : ''}>
              <div className="offline-q-meta">
                <b>{item.label}</b>
                <small>
                  {item.kind === 'substation_visit' ? 'Pengukuran Gardu' : 'Input Beban Harian'} ·{' '}
                  {new Date(item.updatedAt).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}
                </small>
                {item.lastError && <small className="offline-err">{item.conflict ? 'Konflik: ' : 'Gagal: '}{item.lastError}</small>}
              </div>
              <button
                className="btn secondary sm"
                title="Hapus dari antrean"
                onClick={() => {
                  if (window.confirm(`Hapus antrean "${item.label}"? Data ini tidak akan dikirim ke server.`)) {
                    void removeQueuedItem(item.id);
                  }
                }}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
