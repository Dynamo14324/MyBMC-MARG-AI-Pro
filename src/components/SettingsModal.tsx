import { useState } from 'react';
import { Check, KeyRound, Shield, Sliders, Trash2, X } from 'lucide-react';
import { BMC_WARDS } from '../data/bmcWardsMeta';
import type { AppSettings } from '../types';

interface Props {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onWipeVault?: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({ settings, onSave, onWipeVault, onClose }: Props) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const hasKeys = Boolean(draft.geminiApiKey.trim() || draft.openaiApiKey.trim() || draft.proxyUrl.trim());

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col">
      <div className="pt-safe px-4 pb-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/95">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Sliders className="w-4 h-4 text-cyan-400" /> AI, Sensor &amp; Privacy Settings
        </h2>
        <button onClick={onClose} className="p-2 rounded-xl bg-slate-800 text-slate-300">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-safe text-xs">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
              AI Vision Engine Mode
            </div>
            {hasKeys && (
              <button
                onClick={() => setDraft({ ...draft, geminiApiKey: '', openaiApiKey: '', proxyUrl: '' })}
                className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1 font-semibold"
              >
                <KeyRound className="w-3 h-3" /> Clear Keys
              </button>
            )}
          </div>
          <select
            value={draft.aiProvider}
            onChange={(e) => setDraft({ ...draft, aiProvider: e.target.value as AppSettings['aiProvider'] })}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-white"
          >
            <option value="hybrid_auto">Hybrid Auto (Offline YOLO26n + Gemini/OpenAI if key set)</option>
            <option value="offline_yolo_only">100% Offline Edge Only (YOLO26n ONNX + Templates)</option>
            <option value="gemini_byo">Gemini Multimodal (BYO Key / Proxy)</option>
            <option value="openai_compatible">OpenAI-Compatible Vision (GPT-5-mini / Custom)</option>
          </select>

          <div>
            <label className="text-slate-400 block mb-1">Gemini API Key (stored locally on device only)</label>
            <input
              type="password"
              autoComplete="off"
              value={draft.geminiApiKey}
              onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
              placeholder="AIza..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400 block mb-1">Gemini Model</label>
              <select
                value={draft.geminiModel}
                onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-white"
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast)</option>
                <option value="gemini-3.6-flash">gemini-3.6-flash (Accurate)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Deep)</option>
              </select>
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Fallback Ward</label>
              <select
                value={draft.defaultWardCode}
                onChange={(e) => setDraft({ ...draft, defaultWardCode: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-white"
              >
                {BMC_WARDS.map((w) => (
                  <option key={w.code} value={w.code}>
                    Ward {w.geoCode}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Optional Cloudflare / Custom Proxy URL</label>
            <input
              value={draft.proxyUrl}
              onChange={(e) => setDraft({ ...draft, proxyUrl: e.target.value })}
              placeholder="https://your-worker.workers.dev"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-white"
            />
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Optional OpenAI-Compatible API Key</label>
            <input
              type="password"
              autoComplete="off"
              value={draft.openaiApiKey}
              onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-white"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
            Edge AI, IMU Sensor &amp; Privacy
          </div>

          <label className="flex items-center justify-between gap-3 py-1">
            <div>
              <div className="font-semibold text-white">Offline YOLO26n Road-Damage Detector</div>
              <div className="text-[11px] text-slate-400">Bundled 9.5MB RDD2022 ONNX model runs offline</div>
            </div>
            <input
              type="checkbox"
              checked={draft.enableLocalYolo}
              onChange={(e) => setDraft({ ...draft, enableLocalYolo: e.target.checked })}
              className="w-5 h-5 accent-cyan-500"
            />
          </label>

          <label className="flex items-center justify-between gap-3 py-1">
            <div>
              <div className="font-semibold text-white">Privacy Auto-Blur</div>
              <div className="text-[11px] text-slate-400">Softens upper horizon band outside defect boxes</div>
            </div>
            <input
              type="checkbox"
              checked={draft.enablePrivacyBlur}
              onChange={(e) => setDraft({ ...draft, enablePrivacyBlur: e.target.checked })}
              className="w-5 h-5 accent-cyan-500"
            />
          </label>

          <label className="flex items-center justify-between gap-3 py-1">
            <div>
              <div className="font-semibold text-white">IMU Bump-Triggered Detection</div>
              <div className="text-[11px] text-slate-400">Detect pothole jolts via Accelerometer + Gyroscope</div>
            </div>
            <input
              type="checkbox"
              checked={draft.enableImuBumpAssist}
              onChange={(e) => setDraft({ ...draft, enableImuBumpAssist: e.target.checked })}
              className="w-5 h-5 accent-cyan-500"
            />
          </label>

          <div>
            <div className="flex justify-between text-slate-300 mb-1">
              <span>IMU Bump Sensitivity Threshold</span>
              <strong className="text-cyan-400">{draft.imuThresholdG.toFixed(2)} G</strong>
            </div>
            <input
              type="range"
              min="1.15"
              max="2.6"
              step="0.05"
              value={draft.imuThresholdG}
              onChange={(e) => setDraft({ ...draft, imuThresholdG: Number(e.target.value) })}
              className="w-full accent-cyan-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400 px-1">
          <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
          Zero user login required. Zero API keys baked into the app binary.
        </div>

        {onWipeVault && (
          <button
            onClick={async () => {
              if (!confirmWipe) {
                setConfirmWipe(true);
                window.setTimeout(() => setConfirmWipe(false), 3500);
                return;
              }
              await onWipeVault();
              setConfirmWipe(false);
            }}
            className={`w-full rounded-xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border ${
              confirmWipe
                ? 'bg-rose-600 text-white border-rose-400'
                : 'bg-slate-900 text-rose-400 border-rose-900/50 hover:bg-rose-950/30'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmWipe ? 'Tap Again to Wipe All Saved Reports & IMU Logs' : 'Clear Local Evidence Vault'}
          </button>
        )}

        <button
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3.5 text-sm flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" /> Save Settings
        </button>
      </div>
    </div>
  );
}
