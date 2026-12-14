#!/usr/bin/env node

/**
 * Manage and synchronize MatchMaker streak audio announcements via ElevenLabs.
 *
 * Enforces project policies (from elevenlabs-voice-synthesis skill):
 * - Model: eleven_v4_turbo
 * - Speed: 0.85, Stability: 0.5, Similarity Boost: 0.75
 * - Korean Pronunciation Dictionary: sKcMTMc7IZdOIqGSuKGL (v: 3mTzTQzzgwh88Eo3YcRd)
 * - Reads approved voiceList directly from MatchMaker/script.js
 * - Normalizes generated speech MP3s to match -14.4 LUFS
 *
 * Usage:
 *   node scripts/manage-streaks.js check
 *   node scripts/manage-streaks.js generate
 *   node scripts/manage-streaks.js clean
 */

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const SCRIPT_PATH = path.resolve(__dirname, "../script.js");
const AUDIO_DIR = path.resolve(__dirname, "../audio/streaks");
const NORMALIZE_HELPER = path.resolve(__dirname, "../../all-english-media/scripts/normalize-audio.js");

const VARIATIONS = [
  { suffix: "_streak1.mp3", text: "[excited] Bonus turn!" },
  { suffix: "_streak2.mp3", text: "[playful] Another match! Keep going!" },
  { suffix: "_streak3.mp3", text: "[excited] You're on a roll!" },
  { suffix: "_streak4.mp3", text: "[cheerful] Hat trick! Amazing!" },
];

const ELEVENLABS_MODEL_ID = "eleven_v4_turbo";
const ELEVENLABS_SPEED = 0.85;
const ELEVENLABS_PRONUNCIATION_DICT_ID = "sKcMTMc7IZdOIqGSuKGL";
const ELEVENLABS_PRONUNCIATION_VERSION_ID = "3mTzTQzzgwh88Eo3YcRd";

function getVoicesFromScript() {
  const content = fs.readFileSync(SCRIPT_PATH, "utf8");
  const match = content.match(/const voiceList = \[([\s\S]*?)\]/);
  if (!match) {
    throw new Error("Could not find 'voiceList' in script.js");
  }

  const voices = [];
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//")) continue;
    const idMatch = trimmed.match(/"([^"]+)"/);
    if (idMatch) {
      const id = idMatch[1];
      const nameMatch = trimmed.match(/\/\/\s*(.*)/);
      const name = nameMatch ? nameMatch[1].trim() : id;
      voices.push({ id, name });
    }
  }
  return voices;
}

function getExistingAudioFiles() {
  if (!fs.existsSync(AUDIO_DIR)) {
    fs.mkdirSync(AUDIO_DIR, { recursive: true });
  }
  return fs.readdirSync(AUDIO_DIR).filter((file) => file.endsWith(".mp3"));
}

function analyzePool() {
  const voices = getVoicesFromScript();
  const existingFiles = new Set(getExistingAudioFiles());

  const missing = [];
  const configuredFileSet = new Set();

  for (const voice of voices) {
    for (const v of VARIATIONS) {
      const fileName = `${voice.id}${v.suffix}`;
      configuredFileSet.add(fileName);
      if (!existingFiles.has(fileName)) {
        missing.push({
          voice,
          variation: v,
          fileName,
          filePath: path.join(AUDIO_DIR, fileName),
        });
      }
    }
  }

  const orphaned = Array.from(existingFiles).filter((f) => !configuredFileSet.has(f));
  return { voices, existingFiles, missing, orphaned };
}

async function generateMissing(forceAll = false) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error("Error: Missing ELEVENLABS_API_KEY environment variable.");
    process.exit(1);
  }

  const { voices, missing } = analyzePool();
  let toGenerate = missing;
  if (forceAll) {
    toGenerate = [];
    for (const voice of voices) {
      for (const v of VARIATIONS) {
        toGenerate.push({
          voice,
          variation: v,
          fileName: `${voice.id}${v.suffix}`,
          filePath: path.join(AUDIO_DIR, `${voice.id}${v.suffix}`),
        });
      }
    }
  }

  if (toGenerate.length === 0) {
    console.log("Everything is up to date! No streak audio files need generation.");
    return;
  }

  const { hasFfmpeg, normalizeMp3File } = await import(pathToFileURL(NORMALIZE_HELPER).href);
  const ffmpegAvailable = await hasFfmpeg();

  console.log(`Generating ${toGenerate.length} streak audio file(s) via ElevenLabs (${ELEVENLABS_MODEL_ID})...`);

  const CONCURRENCY = 3;
  let completed = 0;
  let idx = 0;

  async function worker() {
    while (idx < toGenerate.length) {
      const item = toGenerate[idx++];
      const url = `https://api.elevenlabs.io/v1/text-to-speech/${item.voice.id}`;
      const payload = {
        text: item.variation.text,
        model_id: ELEVENLABS_MODEL_ID,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          speed: ELEVENLABS_SPEED,
        },
        pronunciation_dictionary_locators: [
          {
            pronunciation_dictionary_id: ELEVENLABS_PRONUNCIATION_DICT_ID,
            version_id: ELEVENLABS_PRONUNCIATION_VERSION_ID,
          },
        ],
      };

      const maxAttempts = 5;
      let buf = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "xi-api-key": apiKey },
          body: JSON.stringify(payload),
        });
        if (res.status === 429 && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 4000 * attempt));
          continue;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} for ${item.fileName}: ${await res.text()}`);
        }
        buf = Buffer.from(await res.arrayBuffer());
        break;
      }

      fs.writeFileSync(item.filePath, buf);
      if (ffmpegAvailable) {
        await normalizeMp3File(item.filePath);
      }
      const size = fs.statSync(item.filePath).size;
      completed++;
      console.log(`[${completed}/${toGenerate.length}] ${item.voice.name}: "${item.variation.text}" -> ${item.fileName} (${Math.round(size / 1024)} KB)`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log("\n✅ Done generating streak audio files.");
}

function cleanOrphaned() {
  const { orphaned } = analyzePool();
  if (orphaned.length === 0) {
    console.log("No orphaned streak audio files found.");
    return;
  }
  for (const file of orphaned) {
    fs.unlinkSync(path.join(AUDIO_DIR, file));
    console.log(`Removed ${file}`);
  }
}

function runCheck() {
  const { voices, existingFiles, missing, orphaned } = analyzePool();
  console.log(`\n=== MatchMaker Streak Audio Status ===`);
  console.log(`Voices in script.js:  ${voices.length}`);
  console.log(`Expected audio files: ${voices.length * VARIATIONS.length}`);
  console.log(`Existing audio files: ${existingFiles.size}`);
  console.log(`Missing variations:   ${missing.length}`);
  console.log(`Orphaned files:       ${orphaned.length}`);
}

const command = process.argv[2] || "check";
if (command === "check" || command === "status") {
  runCheck();
} else if (command === "generate" || command === "sync") {
  generateMissing(process.argv.includes("--force")).catch((err) => {
    console.error("Fatal error:", err.message);
    process.exit(1);
  });
} else if (command === "clean") {
  cleanOrphaned();
} else {
  console.log("Usage: node scripts/manage-streaks.js [check|generate|clean]");
}
