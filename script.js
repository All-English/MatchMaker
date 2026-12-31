import { cardLibrary, initCardLibrary } from "./cardLibrary.js"
const voiceList = [
  "cgSgspJ2msm6clMCkdW9", // Jessica
  "FGY2WhTYpPnrIDTdsKH5", // Laura
  "EXAVITQu4vr4xnSDxMaL", // Sarah
  "hpp4J3VqNfWAUOO0d1Us", // Bella
  "XrExE9yKIg1WjnnlVkGX", // Matilda
  "Z3R5wn05IrDiVCyEkUrK", // Arabella
  "SAz9YHcvj6GT2YYXdXww", // River
  "iP95p4xoKVk53GoZ742B", // Chris
  "TX3LPaxmHKxFdv7VOQHJ", // Liam
  "cjVigY5qzO86Huf0OWal", // Eric
  "N2lVS1w4EtoT3dr4eOWO", // Callum
  "nPczCjzI2devNBz1zQrb", // Brian
  "pqHfZKP75CvOlQylNhV4", // Bill
  "bIHbv24MWmeRgasZH58o", // Will
  "CwhRBWXzGAHq8TQ4Fs17"  // Roger
]

const gameBoard = document.getElementById("game-board")
const pairsInput = document.getElementById("pairs-input")
const resetButton = document.getElementById("reset-button")
const triesDisplay = document.getElementById("tries-display")
const activeUnitsLabel = document.getElementById("active-units-label")

resetButton.addEventListener("click", () => {
  resetGame()
  enablePlayerDragging()
})

let activeCardAudio = null
let activeUnits = []
let activeSeriesKey = "SmartPhonics"
let currentActiveLevelKey = "1"
let currentLoadedClassName = null

function resolveUnitInfo(u) {
  if (!u) return null
  let series = "SmartPhonics"
  let book = null
  let unitNum = null
  let unitNameCandidate = null

  if (typeof u === "object") {
    if (u.series) series = u.series
    if (u.book) book = String(u.book)
    else if (u.level) book = String(u.level)
    if (u.unitName) unitNameCandidate = u.unitName
    if (u.unit !== undefined && u.unit !== null) unitNum = u.unit
  } else if (typeof u === "string") {
    const trimmed = u.trim()
    const parts = trimmed.split("|")
    if (parts.length === 3) {
      const sPrefix = parts[0].trim()
      if (cardLibrary[sPrefix]) {
        series = sPrefix
      } else if (window.SharedClassSync && window.SharedClassSync.toPascalCase && cardLibrary[window.SharedClassSync.toPascalCase(sPrefix)]) {
        series = window.SharedClassSync.toPascalCase(sPrefix)
      } else if (/^(?:LetsSmile|LS)$/i.test(sPrefix)) {
        series = "LetsSmile"
      } else {
        series = "SmartPhonics"
      }
      book = String(parts[1].replace(/^(?:Book|L)/i, "").trim())
      const unitPart = parts[2].trim()
      const uMatch = unitPart.match(/Unit\s*(\d+)/i)
      if (uMatch) {
        unitNum = uMatch[1]
        unitNameCandidate = unitPart
      } else {
        unitNum = unitPart.replace(/^(?:Unit|U)/i, "").trim()
      }
    } else {
      const parsed = window.SharedClassSync ? window.SharedClassSync.toCanonicalUnit(trimmed) : null
      if (parsed) {
        const pSeries = window.SharedClassSync.toPascalCase ? window.SharedClassSync.toPascalCase(parsed.series) : parsed.series
        series = cardLibrary[pSeries] ? pSeries : (cardLibrary[parsed.series] ? parsed.series : "SmartPhonics")
        book = String(parsed.level)
        unitNum = parsed.unit
      } else {
        const mL = trimmed.match(/L(\d+)U(\d+)/i) || trimmed.match(/Book(\d+)\|Unit(\d+)/i) || trimmed.match(/level(\d+):unit(\d+)/i)
        if (mL) {
          book = String(mL[1])
          unitNum = mL[2]
        }
      }
    }
  }

  if (!unitNum && unitNameCandidate) {
    const m = unitNameCandidate.match(/Unit\s*(\d+)/i)
    if (m) unitNum = m[1]
  }

  // Normalize series name to match cardLibrary keys
  if (/^(?:LetsSmile|LS)$/i.test(series)) {
    series = "LetsSmile"
  } else if (cardLibrary[series]) {
    // Already matches a cardLibrary key
  } else if (window.SharedClassSync && window.SharedClassSync.toPascalCase && cardLibrary[window.SharedClassSync.toPascalCase(series)]) {
    series = window.SharedClassSync.toPascalCase(series)
  } else {
    series = "SmartPhonics"
  }

  // Fall back to alternative series if book doesn't exist in current series
  if (!cardLibrary[series]?.[book]) {
    const altSeries = series === "SmartPhonics" ? "LetsSmile" : "SmartPhonics"
    if (cardLibrary[altSeries]?.[book]) {
      series = altSeries
    }
  }

  if (!cardLibrary[series] || !cardLibrary[series][book]) {
    return null
  }

  const bookUnits = cardLibrary[series][book]
  const unitKeys = Object.keys(bookUnits)

  // 1. Exact match if unitNameCandidate is already an exact key
  if (unitNameCandidate && unitKeys.includes(unitNameCandidate)) {
    return { series, book: String(book), unitName: unitNameCandidate }
  }

  // 2. Match by unit number (accurate word boundary: "Unit 1: ...", "Unit 1", etc.)
  if (unitNum !== null && unitNum !== undefined && unitNum !== "") {
    const num = parseInt(unitNum, 10)
    const matchedKey = unitKeys.find((k) => {
      if (k === `Unit ${num}`) return true
      if (k.startsWith(`Unit ${num}:`)) return true
      if (k.startsWith(`Unit ${num} `)) return true
      return false
    })
    if (matchedKey) {
      return { series, book: String(book), unitName: matchedKey }
    }
  }

  // 3. Fallback prefix match
  if (unitNameCandidate) {
    const matchedKey = unitKeys.find((k) => k.startsWith(unitNameCandidate))
    if (matchedKey) {
      return { series, book: String(book), unitName: matchedKey }
    }
  }

  return null
}

function applyUnitsToMatchMaker(canonicalUnits) {
  if (!Array.isArray(canonicalUnits) || canonicalUnits.length === 0) return
  activeUnits = []
  canonicalUnits.forEach((u) => {
    const resolved = resolveUnitInfo(u)
    if (resolved) {
      const alreadyExists = activeUnits.some(
        (existing) =>
          existing.series === resolved.series &&
          existing.book === resolved.book &&
          existing.unitName === resolved.unitName
      )
      if (!alreadyExists) {
        activeUnits.push(resolved)
      }
    }
  })
  if (activeUnits.length > 0) {
    activeSeriesKey = activeUnits[0].series
    currentActiveLevelKey = String(activeUnits[0].book)
  }
  if (typeof loadActiveUnits === "function") loadActiveUnits()
  if (typeof updateUnitsURL === "function") updateUnitsURL()
  if (typeof renderWordSelectionUI === "function") renderWordSelectionUI()
}

function autoSaveCurrentClassUnits() {
  if (typeof window.SharedClassSync === "undefined") return
  const canonicals = activeUnits
    .map((u) => {
      const unitNum = u.unitName.match(/Unit (\d+)/)?.[1] || "1"
      return window.SharedClassSync.toCanonicalUnit(`${u.series}|${u.book}|${unitNum}`)?.id
    })
    .filter(Boolean)
  if (canonicals.length > 0) {
    if (currentLoadedClassName) {
      window.SharedClassSync.saveClassUnits(currentLoadedClassName, canonicals, activeSeriesKey)
    } else if (typeof window.SharedClassSync.saveActiveUnits === "function") {
      window.SharedClassSync.saveActiveUnits(canonicals, activeSeriesKey, null)
    }
  }
}

let combinedUnitItems = []
let currentBook = null
let currentSeries = null
let currentPlayerIndex = 0
let isDraggingEnabled = false
let keepTurnOnMatch = true
let firstSelected = null
let currentTurnCardClicked = false
let currentTurnMatchStreak = 0
let playingTurnAudio = null
let playingKeepGoingAudio = null
let pendingWinnerAnnouncementTimeout = null
let isNarratorEnabled = true
const savedNarratorEnabled = localStorage.getItem("elevenlabs_narrator_enabled")
if (savedNarratorEnabled !== null) {
  isNarratorEnabled = JSON.parse(savedNarratorEnabled)
}
let images = []
let lockBoard = false
let isBoardReady = false
let boardReadyTimeout = null
let matchedPairs = 0
let maxPairs = 8
let minPairs = 2
let numPairs = 0
let players = []
let playerStats = {
  sessionData: {
    lastUpdated: null,
    players: [],
  },
  players: {},
}
let selectedWords = []
let soundMap = {}
let targetLetters = null
let tries = 0
let usedMatchColors = []
let words = []

// Shared player sets and active session keys
const SHARED_SETS_KEY = "shared_player_sets"
const OLD_SETS_KEY = "phonics_player_sets"
const SHARED_ACTIVE_PLAYERS_KEY = "shared_active_players"
const UPSTASH_URL_KEY = "upstash_redis_url"
const UPSTASH_TOKEN_KEY = "upstash_redis_token"

// Get Cloud Sync credentials from SharedClassSync
function getUpstashCredentials() {
  if (window.SharedClassSync?.getCredentials) {
    return window.SharedClassSync.getCredentials()
  }
  return { url: "", token: "" }
}

// Get all saved player sets
function getPlayerSets() {
  const setsJSON = localStorage.getItem(SHARED_SETS_KEY) || localStorage.getItem(OLD_SETS_KEY)
  return setsJSON ? JSON.parse(setsJSON) : {}
}

// Save player sets locally and sync to Upstash
function savePlayerSets(sets) {
  localStorage.setItem(SHARED_SETS_KEY, JSON.stringify(sets))
  syncToUpstash(SHARED_SETS_KEY, sets)
}

// Save active session players locally and sync to Upstash
function saveActiveSessionPlayers(namesArray, className = currentLoadedClassName) {
  if (window.SharedClassSync?.saveActivePlayers) {
    window.SharedClassSync.saveActivePlayers(namesArray, className)
  } else {
    localStorage.setItem(SHARED_ACTIVE_PLAYERS_KEY, JSON.stringify(namesArray))
    syncToUpstash(SHARED_ACTIVE_PLAYERS_KEY, namesArray)
  }
  
  const playerNameInput = document.getElementById("player-names-input")
  if (playerNameInput) {
    playerNameInput.value = namesArray.join(", ")
  }
}

function handleUpstashError(errorMessage) {
  window.SharedClassSync?.clearSyncConfig?.()
  
  const statusEl = document.getElementById("sync-status")
  const syncSummary = document.getElementById("sync-settings-summary")
  const syncDetails = document.getElementById("sync-settings-details")
  
  if (statusEl) {
    statusEl.textContent = errorMessage || "Sync connection error."
    statusEl.className = "api-key-status error"
  }
  if (syncSummary) {
    syncSummary.textContent = "Cloud Sync (Error)"
  }
  if (syncDetails) {
    syncDetails.open = true
  }
}

// Helper to push a key-value pair to Convex via SharedClassSync
async function syncToUpstash(key, data) {
  if (window.SharedClassSync?.syncUpstash) {
    await window.SharedClassSync.syncUpstash(key, data)
  }
}

// Fetch a single key from Convex via SharedClassSync
async function fetchFromUpstash(key) {
  if (window.SharedClassSync?.fetchUpstash) {
    return await window.SharedClassSync.fetchUpstash(key)
  }
  return null
}

function loadPlayerSet(setName, preferActiveSession = false, shouldLoadUnits = true) {
  if (!setName) {
    currentLoadedClassName = null
    const deleteSetBtn = document.getElementById("delete-set-btn")
    if (deleteSetBtn) deleteSetBtn.style.display = "none"
    return
  }

  currentLoadedClassName = setName
  const playerSetSelect = document.getElementById("player-set-select")
  if (playerSetSelect && playerSetSelect.value !== setName) {
    playerSetSelect.value = setName
  }

  const sets = getPlayerSets()
  let rawNames = sets[setName]

  if (!rawNames && window.SharedClassSync?.getActiveSession) {
    const session = window.SharedClassSync.getActiveSession()
    if (session && session.className === setName && Array.isArray(session.players) && session.players.length > 0) {
      rawNames = session.players
    }
  }

  if (rawNames && Array.isArray(rawNames)) {
    const names = (preferActiveSession && window.SharedClassSync?.resolveClassRoster)
      ? window.SharedClassSync.resolveClassRoster(setName, rawNames)
      : rawNames

    const playerNameInput = document.getElementById("player-names-input")
    if (playerNameInput) {
      playerNameInput.value = names.join(", ")
    }
    saveActiveSessionPlayers(names, setName)
    localStorage.setItem("playerNamesInput", names.join(", "))
    loadSavedPlayerNames()
  }

  if (shouldLoadUnits && typeof window.SharedClassSync !== "undefined") {
    try {
      const rawProfiles = localStorage.getItem(window.SharedClassSync.SHARED_CLASS_PROFILES_KEY)
      const profiles = rawProfiles ? JSON.parse(rawProfiles) : {}
      const prof = profiles[setName]
      const latestActiveUnits = window.SharedClassSync.getActiveUnits?.()

      let unitsToApply = (prof && Array.isArray(prof.units) && prof.units.length > 0) ? prof.units : null
      let adoptedFromActiveUnits = false
      let adoptedUpdatedAt = prof?.updatedAt || 0
      if (
        latestActiveUnits &&
        Array.isArray(latestActiveUnits.units) &&
        latestActiveUnits.units.length > 0 &&
        (latestActiveUnits.updatedAt || 0) > (prof?.updatedAt || 0) &&
        (
          latestActiveUnits.className === setName ||
          (
            !latestActiveUnits.className &&
            window.SharedClassSync.isTimestampInCurrentClassSession?.(latestActiveUnits.updatedAt, setName, prof)
          )
        )
      ) {
        unitsToApply = latestActiveUnits.units
        adoptedFromActiveUnits = true
        adoptedUpdatedAt = latestActiveUnits.updatedAt || Date.now()
      }
      if (unitsToApply && unitsToApply.length > 0) {
        applyUnitsToMatchMaker(unitsToApply)
        if (adoptedFromActiveUnits && adoptedUpdatedAt > 0 && setName && window.SharedClassSync?.saveClassUnits) {
          const canonicals = unitsToApply.map((s) => window.SharedClassSync.toCanonicalUnit(s)?.id).filter(Boolean)
          if (canonicals.length > 0) {
            window.SharedClassSync.saveClassUnits(setName, canonicals, latestActiveUnits.curriculumId || activeSeriesKey, adoptedUpdatedAt)
          }
        }
      } else {
        activeUnits = []
        if (typeof loadActiveUnits === "function") loadActiveUnits()
        if (typeof updateUnitsURL === "function") updateUnitsURL()
        if (typeof renderWordSelectionUI === "function") renderWordSelectionUI()
      }
    } catch (e) {
      console.warn("Error applying units in MatchMaker:", e)
    }
  }

  enablePlayerDragging()
  const deleteSetBtn = document.getElementById("delete-set-btn")
  if (deleteSetBtn) deleteSetBtn.style.display = "inline-block"
}

// Perform full sync (pull database updates and merge/overwrite local storage)
async function syncWithUpstashOnLoad() {
  const { url, token } = getUpstashCredentials()
  const hasCreds = Boolean(url && token)

  const statusEl = document.getElementById("sync-status")
  const syncSummary = document.getElementById("sync-settings-summary")
  if (hasCreds && statusEl) {
    statusEl.textContent = "Syncing..."
    statusEl.className = "api-key-status"
  }

  try {
    let activeClassMatch = null
    if (typeof window.SharedClassSync !== "undefined") {
      const { playerSets, classProfiles } = await window.SharedClassSync.loadAllClasses()
      populatePlayerSetSelect()
      activeClassMatch = window.SharedClassSync.findActiveScheduledClass(classProfiles)
    } else if (hasCreds) {
      // 1. Sync sets (Database is source of truth if it exists)
      const dbSets = await fetchFromUpstash(SHARED_SETS_KEY)
      if (dbSets) {
        localStorage.setItem(SHARED_SETS_KEY, JSON.stringify(dbSets))
        populatePlayerSetSelect()
      } else {
        // If cloud is empty but we have local sets, initialize the cloud
        const localSets = getPlayerSets()
        if (Object.keys(localSets).length > 0) {
          await syncToUpstash(SHARED_SETS_KEY, localSets)
        }
      }
    }

    // Check URL parameters for explicit class or unit override
    const urlParams = new URLSearchParams(window.location.search)
    const explicitClass = urlParams.get("class") || urlParams.get("set")
    const hasExplicitClassOverride = Boolean(explicitClass)
    const hasExplicitUnitParams = Boolean(urlParams.get("units")?.trim()) || (urlParams.has("series") && urlParams.has("book") && urlParams.has("unit"))

    if (hasExplicitClassOverride) {
      loadPlayerSet(explicitClass, true, !hasExplicitUnitParams)
    } else if (activeClassMatch) {
      // Priority 1: Scheduled active class in session right now
      loadPlayerSet(activeClassMatch.className, true, !hasExplicitUnitParams)
    } else {
      // Priority 2: Outside class hours, fall back to active session
      let activePlayers = window.SharedClassSync?.getActivePlayers?.()
      if (!activePlayers || activePlayers.length === 0) {
        if (hasCreds) {
          const dbActive = await fetchFromUpstash(SHARED_ACTIVE_PLAYERS_KEY)
          if (Array.isArray(dbActive) && dbActive.length > 0) {
            activePlayers = dbActive
            localStorage.setItem(SHARED_ACTIVE_PLAYERS_KEY, JSON.stringify(dbActive))
          }
        }
      }

      if (Array.isArray(activePlayers) && activePlayers.length > 0) {
        const playerNameInput = document.getElementById("player-names-input")
        if (playerNameInput) {
          playerNameInput.value = activePlayers.join(", ")
        }
        localStorage.setItem("playerNamesInput", activePlayers.join(", "))
        loadSavedPlayerNames()
      }

      const activeSession = window.SharedClassSync?.getActiveSession?.()
      const latestActiveUnits = window.SharedClassSync?.getActiveUnits?.()
      if (activeSession && activeSession.className) {
        const playerSetSelect = document.getElementById("player-set-select")
        if (playerSetSelect) {
          playerSetSelect.value = activeSession.className
        }
        currentLoadedClassName = activeSession.className
        const deleteSetBtn = document.getElementById("delete-set-btn")
        if (deleteSetBtn) deleteSetBtn.style.display = "inline-block"

        // Apply the newest units from either the active session's class profile or shared active units
        if (!hasExplicitUnitParams && typeof window.SharedClassSync !== "undefined") {
          try {
            const rawProfiles = localStorage.getItem(window.SharedClassSync.SHARED_CLASS_PROFILES_KEY)
            const profiles = rawProfiles ? JSON.parse(rawProfiles) : {}
            const prof = profiles[activeSession.className]
            let unitsToApply = (prof && Array.isArray(prof.units) && prof.units.length > 0) ? prof.units : null
            if (
              latestActiveUnits &&
              Array.isArray(latestActiveUnits.units) &&
              latestActiveUnits.units.length > 0 &&
              (latestActiveUnits.updatedAt || 0) > (prof?.updatedAt || 0) &&
              (
                latestActiveUnits.className === activeSession.className ||
                (
                  !latestActiveUnits.className &&
                  window.SharedClassSync.isTimestampInCurrentClassSession?.(latestActiveUnits.updatedAt, activeSession.className, prof)
                )
              )
            ) {
              unitsToApply = latestActiveUnits.units
            }
            if (unitsToApply && unitsToApply.length > 0) {
              applyUnitsToMatchMaker(unitsToApply)
            }
          } catch (e) {}
        }
      } else if (!hasExplicitUnitParams && latestActiveUnits && Array.isArray(latestActiveUnits.units) && latestActiveUnits.units.length > 0) {
        applyUnitsToMatchMaker(latestActiveUnits.units)
      }
    }

    if (hasCreds && statusEl) {
      statusEl.textContent = "Synced successfully!"
      statusEl.className = "api-key-status success"
    }
    if (hasCreds && syncSummary) {
      syncSummary.textContent = "Cloud Sync (Connected)"
    }
  } catch (err) {
    console.error("Error running onload sync:", err)
    if (hasCreds && statusEl) {
      statusEl.textContent = "Sync failed."
      statusEl.className = "api-key-status error"
    }
    if (hasCreds && syncSummary) {
      syncSummary.textContent = "Cloud Sync (Error)"
    }
  }
}

function populatePlayerSetSelect() {
  const select = document.getElementById("player-set-select")
  const deleteBtn = document.getElementById("delete-set-btn")
  if (!select) return

  select.innerHTML = '<option value="">-- Load Saved List --</option>'

  const sets = getPlayerSets()
  Object.keys(sets).sort().forEach((setName) => {
    const opt = document.createElement("option")
    opt.value = setName
    opt.textContent = setName
    select.appendChild(opt)
  })

  if (currentLoadedClassName && sets[currentLoadedClassName]) {
    select.value = currentLoadedClassName
    if (deleteBtn) deleteBtn.style.display = "inline-block"
  } else if (deleteBtn) {
    deleteBtn.style.display = "none"
  }
}

const cardWordAudioCache = new Map()

// Preload sound files
const matchSound = preloadSingleSound("data/soundfx/match-sound.mp3")
const completeSound = preloadSingleSound("data/soundfx/complete-sound.mp3")
const wrongSound = preloadSingleSound("data/soundfx/wrong-sound.mp3")

function getOrCreatePreloadedAudio(src) {
  if (!src) return null
  const key = String(src).trim()
  if (!key) return null
  if (cardWordAudioCache.has(key)) {
    return cardWordAudioCache.get(key)
  }
  const audio = new Audio()
  audio.preload = "auto"
  audio.src = key
  try {
    audio.load()
  } catch (e) {}
  cardWordAudioCache.set(key, audio)
  return audio
}

// Function to preload audio
function preloadSoundsArray(items) {
  const validItems = items.filter((item) => item.sound)
  const map = validItems.reduce((acc, item) => {
    acc[item.word] = getOrCreatePreloadedAudio(item.sound)
    if (item.imageSound) {
      acc[item.image] = getOrCreatePreloadedAudio(item.imageSound)
    }
    return acc
  }, {})

  // Also preload multi-voice CDN variations once the word manifest is ready
  if (typeof window !== "undefined" && window.SharedClassSync?.getWordAudioUrls) {
    Promise.resolve(window.SharedClassSync.loadWordAudioManifest?.())
      .catch(() => null)
      .then(() => {
        const mode = (
          document.getElementById("word-voice-mode-select")?.value ||
          localStorage.getItem("word_voice_mode") ||
          "mixed"
        ).toLowerCase()
        for (const item of validItems) {
          const trimmedWord = (item.word || "").trim()
          const isSingleLetterWord =
            trimmedWord.length <= 1 ||
            (/^([A-Z])[a-z]$/.test(trimmedWord) && trimmedWord[0].toLowerCase() === trimmedWord[1]) ||
            Boolean(item.sound && item.sound.includes("SingleLetters/"))
          const isLocalLetsSmile =
            currentSeries === "LetsSmile" ||
            Boolean(item.sound && /^(\.\/)?data\/LetsSmile\//i.test(item.sound))

          if (item.imageSound) {
            const vocab = item.imageSound.split("/").pop().replace(/\.mp3$/i, "")
            const urls = window.SharedClassSync.getWordAudioUrls(vocab, {
              officialUrl: item.imageSound,
              mode,
            })
            urls.forEach((u) => getOrCreatePreloadedAudio(u))
          } else if (!isSingleLetterWord && !isLocalLetsSmile && trimmedWord.length > 1) {
            const urls = window.SharedClassSync.getWordAudioUrls(trimmedWord, {
              officialUrl: item.sound,
              mode,
            })
            urls.forEach((u) => getOrCreatePreloadedAudio(u))
          }
        }
      })
  }

  return map
}

function preloadSingleSound(src) {
  return getOrCreatePreloadedAudio(src)
}

function playSound(sound, { suppressErrorLog = false } = {}) {
  return new Promise((resolve) => {
    let settled = false

    const finish = (success = true) => {
      if (settled) return
      settled = true
      clearTimeout(safetyTimeout)
      sound.removeEventListener("ended", onEnded)
      sound.removeEventListener("interrupted", onEnded)
      sound.removeEventListener("error", onError)
      resolve(success)
    }

    const onEnded = () => finish(true)
    const onError = () => finish(false)

    sound.addEventListener("ended", onEnded, { once: true })
    sound.addEventListener("interrupted", onEnded, { once: true })
    sound.addEventListener("error", onError, { once: true })

    // Safety timeout: no phonics clip in MatchMaker exceeds 4s.
    // If ended event never fires for any reason, release lock after 5s max so game never gets stuck.
    const safetyTimeout = setTimeout(() => finish(true), 5000)

    sound.play().catch((error) => {
      if (!suppressErrorLog) {
        console.error("Error playing sound:", error)
      }
      finish(false)
    })
  })
}

async function playCardAudioWithFallback(candidateUrls, fallbackAudio) {
  const uniqueUrls = [...new Set((candidateUrls || []).filter(Boolean))]
  if (uniqueUrls.length > 0) {
    const firstIndex = Math.floor(Math.random() * uniqueUrls.length)
    const orderedUrls = [
      uniqueUrls[firstIndex],
      ...uniqueUrls.filter((_, idx) => idx !== firstIndex),
    ]

    for (let i = 0; i < orderedUrls.length; i++) {
      const audio = getOrCreatePreloadedAudio(orderedUrls[i]) || new Audio(orderedUrls[i])
      audio.currentTime = 0
      activeCardAudio = audio
      const hasFallback = i < orderedUrls.length - 1 || Boolean(fallbackAudio)
      const ok = await playSound(audio, { suppressErrorLog: hasFallback })
      if (ok) return true
    }
  }

  if (fallbackAudio) {
    fallbackAudio.currentTime = 0
    activeCardAudio = fallbackAudio
    return await playSound(fallbackAudio)
  }

  return false
}

function getRandomMatchColor() {
  const matchColors = [
    "matched-1",
    "matched-2",
    "matched-3",
    "matched-4",
    "matched-5",
    "matched-6",
    "matched-7",
    "matched-8",
  ]

  // If all colors have been used, reset the available colors
  if (usedMatchColors.length === matchColors.length) {
    usedMatchColors = []
  }

  // Filter out already used colors
  const availableColors = matchColors.filter(
    (color) => !usedMatchColors.includes(color)
  )

  // Select a random color from available colors
  const randomIndex = Math.floor(Math.random() * availableColors.length)
  const selectedColor = availableColors[randomIndex]

  // Mark the color as used
  usedMatchColors.push(selectedColor)

  return selectedColor
}

function initializePlayerStats() {
  const saved = localStorage.getItem("matchingGamePlayerStats")
  if (saved) {
    playerStats = JSON.parse(saved)
    checkSessionExpiry()
  }

  playerStats.sessionData = {
    lastUpdated: Date.now(),
    players: players.map((p) => p.name),
  }

  players.forEach((player) => {
    if (!playerStats.players[player.name]) {
      playerStats.players[player.name] = {
        allTime: {
          gamesPlayed: 0,
          gamesWon: 0,
          totalMatchesFound: 0,
        },
        session: {
          sessionGamesWon: 0,
          sessionMatchesFound: 0,
        },
        headToHead: {},
      }
    }

    players.forEach((opponent) => {
      if (player.name !== opponent.name) {
        playerStats.players[player.name].headToHead[opponent.name] =
          playerStats.players[player.name].headToHead[opponent.name] || 0
      }
    })
  })

  savePlayerStats()
}

function checkSessionExpiry() {
  const thirtyMinutes = 30 * 60 * 1000
  const now = Date.now()

  let shouldResetSession = false

  // console.log("Last updated:", playerStats.sessionData.lastUpdated)
  // console.log("Current time:", now)
  // console.log("Difference:", now - playerStats.sessionData.lastUpdated)

  // Check if session is expired
  if (now - playerStats.sessionData.lastUpdated > thirtyMinutes) {
    console.log("Session expired due to time")
    shouldResetSession = true
  }

  // Check if player list changed
  const currentPlayers = players.map((p) => p.name).sort()
  const storedPlayers = [...playerStats.sessionData.players].sort()

  if (JSON.stringify(currentPlayers) !== JSON.stringify(storedPlayers)) {
    shouldResetSession = true
  }

  if (shouldResetSession) {
    resetSessionStats()
  }
}

function resetSessionStats() {
  playerStats.sessionData = {
    lastUpdated: Date.now(),
    players: players.map((p) => p.name),
  }

  Object.keys(playerStats.players).forEach((playerName) => {
    playerStats.players[playerName].session = {
      sessionGamesWon: 0,
      sessionMatchesFound: 0,
    }
  })

  savePlayerStats()
}

function savePlayerStats() {
  playerStats.sessionData.lastUpdated = Date.now()
  localStorage.setItem("matchingGamePlayerStats", JSON.stringify(playerStats))
}

function updateStatsForMatch(playerName) {
  const player = playerStats.players[playerName]
  if (player) {
    player.allTime.totalMatchesFound++
    player.session.sessionMatchesFound++
  }
}

function updateStatsAfterWin(highestScore) {
  // Get all winners in an array
  const winners = players.filter((player) => player.score === highestScore)

  // Update games played for all players
  players.forEach((player) => {
    if (playerStats.players[player.name]) {
      playerStats.players[player.name].allTime.gamesPlayed++
    }
  })

  // Update winner stats
  winners.forEach((winner) => {
    if (playerStats.players[winner.name]) {
      const winnerStats = playerStats.players[winner.name]
      winnerStats.allTime.gamesWon++
      winnerStats.session.sessionGamesWon++

      // Update head-to-head records
      players.forEach((player) => {
        if (player.name !== winner.name) {
          winnerStats.headToHead[player.name] =
            (winnerStats.headToHead[player.name] || 0) + 1
        }
      })
    }
  })

  savePlayerStats()
}

// Player reordering functions
function shufflePlayers() {
  if (players.length < 2) return

  const originalOrder = [...players]
  let maxAttempts = 100
  let validShuffle = false

  while (!validShuffle && maxAttempts > 0) {
    // Perform shuffle
    for (let i = players.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[players[i], players[j]] = [players[j], players[i]]
    }

    // Check that the entire order is not identical to the original
    validShuffle = players.some(
      (player, index) => player !== originalOrder[index]
    )
    maxAttempts--
  }

  updatePlayerScores()
  saveActiveSessionPlayers(players.map((p) => p.name))
}

function enablePlayerDragging() {
  if (players.length < 2) return

  isDraggingEnabled = true
  const scoresDiv = document.getElementById("player-scores")
  const shuffleBtn = document.getElementById("shuffle-btn")
  if (shuffleBtn) shuffleBtn.style.display = "inline-block"
  const dragBtn = document.getElementById("drag-btn")
  if (dragBtn) dragBtn.style.display = "inline-block"

  scoresDiv.querySelectorAll(".player-card").forEach((div) => {
    div.draggable = true
    div.classList.add("draggable")

    const handle = div.querySelector(".drag-handle")
    if (handle) handle.style.display = "inline-block"

    div.addEventListener("dragstart", handleDragStart)
    div.addEventListener("dragover", handleDragOver)
    div.addEventListener("dragenter", handleDragEnter)
    div.addEventListener("dragleave", handleDragLeave)
    div.addEventListener("dragend", handleDragEnd)
    div.addEventListener("drop", handleDrop)
  })
}

function disablePlayerDragging(shouldAnnounce = true) {
  isDraggingEnabled = false
  const scoresDiv = document.getElementById("player-scores")
  const shuffleBtn = document.getElementById("shuffle-btn")
  if (shuffleBtn) shuffleBtn.style.display = "none"
  const dragBtn = document.getElementById("drag-btn")
  if (dragBtn) dragBtn.style.display = "none"

  scoresDiv.querySelectorAll(".player-card").forEach((div) => {
    div.draggable = false
    div.classList.remove("draggable")

    const handle = div.querySelector(".drag-handle")
    if (handle) handle.style.display = "none"

    div.removeEventListener("dragstart", handleDragStart)
    div.removeEventListener("dragover", handleDragOver)
    div.removeEventListener("dragenter", handleDragEnter)
    div.removeEventListener("dragleave", handleDragLeave)
    div.removeEventListener("dragend", handleDragEnd)
    div.removeEventListener("drop", handleDrop)
  })
  if (shouldAnnounce) {
    announceCurrentPlayerTurn()
  }
}

let isDraggingPlayer = false

function handleDragStart(e) {
  isDraggingPlayer = true
  const card = e.target.closest(".player-card")
  if (card) {
    e.dataTransfer.setData("text/plain", card.dataset.playerName)
  }
}

function handleDragOver(e) {
  e.preventDefault()
}

function handleDragEnter(e) {
  e.preventDefault()
  const card = e.target.closest(".player-card")
  if (card) {
    card.classList.add("drag-over")
  }
}

function handleDragLeave(e) {
  const card = e.target.closest(".player-card")
  if (card) {
    card.classList.remove("drag-over")
  }
}

function handleDragEnd(e) {
  document.querySelectorAll(".player-card").forEach((card) => {
    card.classList.remove("drag-over")
  })
  setTimeout(() => {
    isDraggingPlayer = false
  }, 100)
}

function handleDrop(e) {
  e.preventDefault()
  const dropTarget = e.target.closest(".player-card")
  if (dropTarget) {
    dropTarget.classList.remove("drag-over")
  }
  const draggedName = e.dataTransfer.getData("text/plain")

  if (!dropTarget || !draggedName) return

  const draggedIndex = players.findIndex((p) => p.name === draggedName)
  const dropIndex = players.findIndex(
    (p) => p.name === dropTarget.dataset.playerName
  )

  if (draggedIndex !== -1 && dropIndex !== -1) {
    ;[players[draggedIndex], players[dropIndex]] = [
      players[dropIndex],
      players[draggedIndex],
    ]
    updatePlayerScores()
    saveActiveSessionPlayers(players.map((p) => p.name))
  }
}

function isMatch(first, second) {
  // Helper function
  function addPlayerTagsAndUpdateScore(first, second) {
    if (!players || !players[currentPlayerIndex]) {
      // No players are added
      return
    }

    // Add player tag to matched cards
    const playerTag = document.createElement("div")
    playerTag.className = "player-tag"
    playerTag.textContent = players[currentPlayerIndex].name
    first.appendChild(playerTag.cloneNode(true))
    second.appendChild(playerTag)

    // Update player score
    players[currentPlayerIndex].score++
    updatePlayerScores()
  }

  const firstContent = first.dataset.content
  const secondContent = second.dataset.content

  const matchedItem = combinedUnitItems.find(
    (item) =>
      (item.word === firstContent && item.image === secondContent) ||
      (item.image === firstContent && item.word === secondContent)
  )

  if (matchedItem) {
    const matchColor = getRandomMatchColor()
    first.classList.add("matched", matchColor)
    second.classList.add("matched", matchColor)
    addPlayerTagsAndUpdateScore(first, second)
    return true
  }
  return false
}

// --- Word / Unit Selection (Word-Tac-Toe style) ---

function getUnitDisplayInfo(series, book, unitName) {
  const m = unitName.match(/^Unit\s*(\d+)(?::\s*(.*))?/i)
  const unitNum = m ? m[1] : unitName
  let title = m && m[2] ? m[2].trim() : ""

  if (!title) {
    const items = cardLibrary[series]?.[book]?.[unitName]
    if (Array.isArray(items)) {
      const meta = items.find((it) => it.targetLetters)
      if (meta && meta.targetLetters) {
        title = meta.targetLetters
      }
    }
  }

  return {
    unitNum,
    indexLabel: `Unit ${unitNum}`,
    titleLabel: title
  }
}

function populateSeriesSelector() {
  const seriesSelectEl = document.getElementById("series-select")
  const seriesSelectField = document.getElementById("series-select-field")
  if (!seriesSelectEl) return

  const allSeries = Object.keys(cardLibrary)
  const hiddenSlugs = window.SharedClassSync ? window.SharedClassSync.getHiddenBooks() : []
  let visibleSeries = allSeries.filter((series) => {
    const slug = window.SharedClassSync ? window.SharedClassSync.toSeriesSlug(series) : series.toLowerCase()
    return !hiddenSlugs.includes(slug)
  })
  if (visibleSeries.length === 0 && allSeries.length > 0) {
    visibleSeries = [allSeries[0]]
  }

  if (!visibleSeries.includes(activeSeriesKey)) {
    if (allSeries.includes(activeSeriesKey)) {
      visibleSeries.push(activeSeriesKey)
    } else if (visibleSeries.length > 0) {
      activeSeriesKey = visibleSeries[0]
    }
  }

  if (seriesSelectField) {
    seriesSelectField.style.display = allSeries.length > 1 ? "flex" : "none"
  }

  seriesSelectEl.innerHTML = ""
  visibleSeries.forEach((series) => {
    const opt = document.createElement("option")
    opt.value = series
    opt.textContent = window.SharedClassSync ? window.SharedClassSync.toSeriesDisplayName(series) : series
    if (series === activeSeriesKey) opt.selected = true
    seriesSelectEl.appendChild(opt)
  })

  seriesSelectEl.onchange = (e) => {
    handleSeriesChange(e.target.value)
  }
}

function renderLevelTabs() {
  const tabsContainer = document.getElementById("unit-level-tabs")
  if (!tabsContainer) return

  tabsContainer.innerHTML = ""

  const seriesData = cardLibrary[activeSeriesKey] || {}
  const levelKeys = Object.keys(seriesData).sort((a, b) => {
    const numA = parseInt(a, 10)
    const numB = parseInt(b, 10)
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB
    return a.localeCompare(b)
  })

  if (levelKeys.length === 0) return

  if (!levelKeys.includes(String(currentActiveLevelKey))) {
    currentActiveLevelKey = levelKeys[0]
  }

  levelKeys.forEach((lvlKey) => {
    const btn = document.createElement("button")
    btn.type = "button"
    btn.role = "tab"
    btn.className = "level-tab-btn"
    const isSelected = String(lvlKey) === String(currentActiveLevelKey)
    btn.setAttribute("aria-selected", isSelected ? "true" : "false")
    btn.setAttribute("tabindex", isSelected ? "0" : "-1")

    const labelSpan = document.createElement("span")
    labelSpan.textContent = `Level ${lvlKey}`
    btn.appendChild(labelSpan)

    // Count selected units belonging to this level and series
    let levelSelectedCount = 0
    activeUnits.forEach((u) => {
      if (u.series === activeSeriesKey && String(u.book) === String(lvlKey)) {
        levelSelectedCount++
      }
    })

    if (levelSelectedCount > 0) {
      btn.title = `Level ${lvlKey} (${levelSelectedCount} unit${levelSelectedCount > 1 ? "s" : ""} selected)`
      const dot = document.createElement("span")
      dot.className = "level-tab-dot"
      dot.setAttribute("aria-hidden", "true")
      btn.appendChild(dot)
    } else {
      btn.title = `Level ${lvlKey}`
    }

    btn.addEventListener("click", () => {
      currentActiveLevelKey = String(lvlKey)
      renderLevelTabs()
      renderActiveLevelToolbar()
      renderUnitChipsGrid()
    })

    tabsContainer.appendChild(btn)
  })
}

function renderActiveLevelToolbar() {
  const toggleBtn = document.getElementById("toggle-level-all-btn")
  if (!toggleBtn) return

  const seriesData = cardLibrary[activeSeriesKey] || {}
  const currentUnits = seriesData[currentActiveLevelKey] || {}
  const unitKeys = Object.keys(currentUnits)
  const totalUnitsInLevel = unitKeys.length

  if (totalUnitsInLevel === 0) {
    toggleBtn.style.display = "none"
    return
  }
  toggleBtn.style.display = "inline-flex"

  let selectedInLevel = 0
  unitKeys.forEach((uKey) => {
    const exists = activeUnits.some(
      (u) => u.series === activeSeriesKey && String(u.book) === String(currentActiveLevelKey) && u.unitName === uKey
    )
    if (exists) selectedInLevel++
  })

  if (selectedInLevel === totalUnitsInLevel && totalUnitsInLevel > 0) {
    toggleBtn.textContent = "Deselect All"
  } else {
    toggleBtn.textContent = "Select All"
  }

  toggleBtn.onclick = () => {
    toggleLevelAll()
  }
}

function toggleLevelAll() {
  const seriesData = cardLibrary[activeSeriesKey] || {}
  const currentUnits = seriesData[currentActiveLevelKey] || {}
  const unitKeys = Object.keys(currentUnits)
  if (unitKeys.length === 0) return

  let selectedCount = 0
  unitKeys.forEach((uKey) => {
    const exists = activeUnits.some(
      (u) => u.series === activeSeriesKey && String(u.book) === String(currentActiveLevelKey) && u.unitName === uKey
    )
    if (exists) selectedCount++
  })

  if (selectedCount === unitKeys.length) {
    // Deselect all in this level
    activeUnits = activeUnits.filter(
      (u) => !(u.series === activeSeriesKey && String(u.book) === String(currentActiveLevelKey))
    )
  } else {
    // Select all in this level
    unitKeys.forEach((uKey) => {
      const exists = activeUnits.some(
        (u) => u.series === activeSeriesKey && String(u.book) === String(currentActiveLevelKey) && u.unitName === uKey
      )
      if (!exists) {
        const resolved = resolveUnitInfo({
          series: activeSeriesKey,
          book: currentActiveLevelKey,
          unitName: uKey
        })
        if (resolved) {
          activeUnits.push(resolved)
        }
      }
    })
  }

  loadActiveUnits()
  autoSaveCurrentClassUnits()
  updateUnitsURL()
  renderLevelTabs()
  renderActiveLevelToolbar()
  renderUnitChipsGrid()
}

function renderUnitChipsGrid() {
  const grid = document.getElementById("unit-chips-grid")
  if (!grid) return

  grid.innerHTML = ""

  const seriesData = cardLibrary[activeSeriesKey] || {}
  const currentUnits = seriesData[currentActiveLevelKey] || {}
  const unitKeys = Object.keys(currentUnits)

  unitKeys.forEach((unitName) => {
    const isSelected = activeUnits.some(
      (u) => u.series === activeSeriesKey && String(u.book) === String(currentActiveLevelKey) && u.unitName === unitName
    )

    const chip = document.createElement("button")
    chip.type = "button"
    chip.className = "unit-chip"
    chip.setAttribute("aria-pressed", isSelected ? "true" : "false")

    const info = getUnitDisplayInfo(activeSeriesKey, currentActiveLevelKey, unitName)

    const indexSpan = document.createElement("span")
    indexSpan.className = "unit-chip-index"
    indexSpan.textContent = info.indexLabel
    chip.appendChild(indexSpan)

    if (info.titleLabel) {
      const titleSpan = document.createElement("span")
      titleSpan.className = "unit-chip-title"
      titleSpan.textContent = info.titleLabel
      titleSpan.title = info.titleLabel
      chip.appendChild(titleSpan)
    }

    chip.addEventListener("click", () => {
      toggleUnit(activeSeriesKey, currentActiveLevelKey, unitName)
    })

    grid.appendChild(chip)
  })
}

function toggleUnit(series, book, unitName) {
  const index = activeUnits.findIndex(
    (u) => u.series === series && String(u.book) === String(book) && u.unitName === unitName
  )

  if (index >= 0) {
    activeUnits.splice(index, 1)
  } else {
    const resolved = resolveUnitInfo({ series, book, unitName })
    if (resolved) {
      activeUnits.push(resolved)
    }
  }

  loadActiveUnits()
  autoSaveCurrentClassUnits()
  updateUnitsURL()
  renderLevelTabs()
  renderActiveLevelToolbar()
  renderUnitChipsGrid()
}

function handleSeriesChange(newSeries) {
  if (activeSeriesKey === newSeries) return
  if (activeUnits.length > 0 &&
      !confirm("Switch series? This will clear your current unit selections.")) {
    const seriesSelect = document.getElementById("series-select")
    if (seriesSelect) seriesSelect.value = activeSeriesKey
    return
  }
  activeSeriesKey = newSeries
  activeUnits = []
  const firstLevel = Object.keys(cardLibrary[newSeries] || {})[0] || "1"
  currentActiveLevelKey = firstLevel

  loadActiveUnits()
  autoSaveCurrentClassUnits()
  updateUnitsURL()
  renderWordSelectionUI()
}

function handleResetUnits() {
  activeUnits = []
  loadActiveUnits()
  autoSaveCurrentClassUnits()
  updateUnitsURL()
  renderLevelTabs()
  renderActiveLevelToolbar()
  renderUnitChipsGrid()
}

function renderWordSelectionUI() {
  populateSeriesSelector()
  renderLevelTabs()
  renderActiveLevelToolbar()
  renderUnitChipsGrid()
}

function createUnitSelector() {
  const urlParams = new URLSearchParams(window.location.search)
  const unitsParam = urlParams.get("units")
  const seriesParam = urlParams.get("series")
  const bookParam = urlParams.get("book")
  const unitParam = urlParams.get("unit")

  if (unitsParam !== null && unitsParam.trim() !== "") {
    activeUnits = []
    const unitSpecs = unitsParam.split(",")
    unitSpecs.forEach((spec) => {
      const resolved = resolveUnitInfo(spec)
      if (resolved) {
        const alreadyExists = activeUnits.some(
          (u) =>
            u.series === resolved.series &&
            u.book === resolved.book &&
            u.unitName === resolved.unitName
        )
        if (!alreadyExists) {
          activeUnits.push(resolved)
        }
      }
    })
  } else if (seriesParam && bookParam && unitParam) {
    activeUnits = []
    const resolved = resolveUnitInfo({ series: seriesParam, book: bookParam, unit: unitParam })
    if (resolved) {
      activeUnits.push(resolved)
    }
  }

  if (activeUnits.length > 0) {
    activeSeriesKey = activeUnits[0].series
    currentActiveLevelKey = String(activeUnits[0].book)
  } else if (seriesParam) {
    const sSlug = window.SharedClassSync ? window.SharedClassSync.toPascalCase(seriesParam) : seriesParam
    if (cardLibrary[sSlug]) activeSeriesKey = sSlug
    if (bookParam && cardLibrary[activeSeriesKey]?.[bookParam]) {
      currentActiveLevelKey = String(bookParam)
    }
  }

  renderWordSelectionUI()
}

function highlightTargetSounds(word, targetSoundString) {
  if (!word) return ""
  if (!targetSoundString) {
    if (
      currentBook === "1" &&
      currentSeries === "SmartPhonics" &&
      word.length === 2 &&
      word[0].toUpperCase() === word[0] &&
      word[1].toLowerCase() === word[1]
    ) {
      return `${word[0]}<span class="target-sounds">${word[1]}</span>`
    }
    return word
  }

  // Parse target sounds: split by comma, slash, or space; trim; filter empty
  const rawTargets = targetSoundString
    .split(/[,/]+/)
    .flatMap((s) => s.trim().includes(" ") && !s.includes("_") ? s.trim().split(/\s+/) : [s.trim()])
    .map((s) => s.toLowerCase())
    .filter(Boolean)

  if (rawTargets.length === 0) {
    return word
  }

  // Sort longest targets first so letter combinations (e.g. "ai", "str", "bl")
  // take precedence over single letters (e.g. "a", "s", "b")
  const targetSounds = [...rawTargets].sort((a, b) => b.length - a.length)

  let resultHTML = ""
  let i = 0
  const len = word.length

  while (i < len) {
    let foundMatch = false

    for (const sound of targetSounds) {
      // Split-vowel support (e.g., "a_e", "i_e", "o_e", "u_e")
      if (sound.includes("_")) {
        const parts = sound.split("_")
        if (
          parts.length === 2 &&
          parts[0] &&
          parts[1] &&
          i + 2 < len &&
          word[i].toLowerCase() === parts[0] &&
          word[i + 2].toLowerCase() === parts[1]
        ) {
          resultHTML += `<span class="target-sounds">${word[i]}</span>`
          resultHTML += word[i + 1]
          resultHTML += `<span class="target-sounds">${word[i + 2]}</span>`
          i += 3
          foundMatch = true
          break
        }
      } else {
        // Standard contiguous sound match (e.g., "fr", "bl", "ea", "a")
        if (word.slice(i, i + sound.length).toLowerCase() === sound) {
          resultHTML += `<span class="target-sounds">${word.slice(
            i,
            i + sound.length
          )}</span>`
          i += sound.length
          foundMatch = true
          break
        }
      }
    }

    if (!foundMatch) {
      resultHTML += word[i]
      i++
    }
  }

  return resultHTML
}

function createCards() {
  // console.log("Creating cards...")
  // console.log("Words:", words)

  // Group available unique items by active unit
  const unitsData = activeUnits.map((u) => {
    const unitItems = cardLibrary[u.series]?.[u.book]?.[u.unitName] || []
    const validItems = Array.isArray(unitItems)
      ? unitItems.filter((item) => item.word && item.image)
      : []
    const uniqueValidItems = []
    validItems.forEach((item) => {
      const exists = uniqueValidItems.some(
        (ui) => ui.word === item.word && ui.image === item.image
      )
      if (!exists) {
        uniqueValidItems.push(item)
      }
    })
    return {
      series: u.series,
      book: u.book,
      unitName: u.unitName,
      items: uniqueValidItems,
      selected: []
    }
  })

  // Calculate total unique pairs across all active units
  const allUniquePairs = []
  unitsData.forEach((ud) => {
    ud.items.forEach((item) => {
      const exists = allUniquePairs.some(
        (p) => p.word === item.word && p.image === item.image
      )
      if (!exists) {
        allUniquePairs.push(item)
      }
    })
  })

  // Target number of pairs: the user's maxPairs, with a minimum of minWordLength.
  // totalUniqueCount is NOT a cap — the duplication logic fills any shortfall.
  const totalUniqueCount = allUniquePairs.length
  if (totalUniqueCount === 0) {
    isBoardReady = true
    if (gameBoard) gameBoard.classList.remove("board-animating")
    return
  }

  // numPairs = whatever the user chose (bounded by input min/max attributes)
  numPairs = maxPairs

  // 1. Select unique pairs using round-robin among units
  const selectedPairs = []
  let progress = true
  while (selectedPairs.length < numPairs && progress) {
    progress = false
    for (let i = 0; i < unitsData.length; i++) {
      if (selectedPairs.length >= numPairs) break

      const ud = unitsData[i]
      const availableItems = ud.items.filter((item) => {
        return !selectedPairs.some(
          (sp) => sp.word === item.word && sp.image === item.image
        )
      })

      if (availableItems.length > 0) {
        const idx = Math.floor(Math.random() * availableItems.length)
        const chosen = availableItems[idx]
        selectedPairs.push(chosen)
        ud.selected.push(chosen)
        progress = true
      }
    }
  }

  // 2. If we still need more pairs (due to duplication to reach minWordLength),
  // duplicate selected pairs using round-robin among units
  if (selectedPairs.length < numPairs) {
    const eligibleUnits = unitsData.filter((ud) => ud.selected.length > 0)
    if (eligibleUnits.length > 0) {
      eligibleUnits.forEach((ud) => {
        ud.dupCounts = new Array(ud.selected.length).fill(0)
      })

      let dupProgress = true
      while (selectedPairs.length < numPairs && dupProgress) {
        dupProgress = false
        for (let i = 0; i < eligibleUnits.length; i++) {
          if (selectedPairs.length >= numPairs) break

          const ud = eligibleUnits[i]
          const minDups = Math.min(...ud.dupCounts)
          const candidates = ud.dupCounts
            .map((count, idx) => (count === minDups ? idx : -1))
            .filter((idx) => idx !== -1)

          if (candidates.length > 0) {
            const randCandidateIdx = candidates[Math.floor(Math.random() * candidates.length)]
            const chosen = ud.selected[randCandidateIdx]
            selectedPairs.push(chosen)
            ud.dupCounts[randCandidateIdx]++
            dupProgress = true
          }
        }
      }
    }
  }

  // Create pairs first
  const pairs = selectedPairs.map((item) => ({
    word: item.word,
    image: item.image,
  }))

  // Create array of all items
  let items = pairs.flatMap((pair) => [pair.word, pair.image])

  // Fisher-Yates shuffle
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }

  items.forEach((item, index) => {
    const container = document.createElement("div")
    container.className = "card-container"
    container.style.setProperty("--index", index)

    const card = document.createElement("div")
    card.classList.add("card", "hidden")
    card.dataset.content = item

    // Create front side with number
    const numberSide = document.createElement("div")
    numberSide.classList.add("number")
    numberSide.textContent = (index + 1).toString()
    card.appendChild(numberSide)

    const imageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp"]

    // Create back side with content (image or word)
    if (imageExtensions.some((ext) => item.endsWith(ext))) {
      const imgContainer = document.createElement("div")
      imgContainer.classList.add("image")
      const img = document.createElement("img")
      img.src = item
      imgContainer.appendChild(img)
      card.appendChild(imgContainer)
    } else {
      const wordContainer = document.createElement("div")
      wordContainer.classList.add("word")
      wordContainer.innerHTML = highlightTargetSounds(item, targetLetters)
      card.appendChild(wordContainer)
    }

    container.appendChild(card)
    gameBoard.appendChild(container)
  })

  adjustGridSizing()

  // Kid-proof: Lock the board while cards are animating into the grid
  const containers = gameBoard.querySelectorAll(".card-container")
  const totalContainers = containers.length

  const onBoardReady = () => {
    if (boardReadyTimeout) {
      clearTimeout(boardReadyTimeout)
      boardReadyTimeout = null
    }
    isBoardReady = true
    if (gameBoard) {
      gameBoard.classList.remove("board-animating")
    }
  }

  if (totalContainers === 0) {
    onBoardReady()
  } else {
    isBoardReady = false
    if (gameBoard) {
      gameBoard.classList.add("board-animating")
    }

    const lastContainer = containers[totalContainers - 1]
    if (lastContainer) {
      lastContainer.addEventListener("animationend", onBoardReady, { once: true })
    }

    // Safety fallback timeout: each card has 0.075s stagger + 0.5s duration.
    // Add 100ms safety buffer so board is guaranteed to unlock even if animationend is dropped.
    const maxAnimMs = Math.ceil(((totalContainers - 1) * 0.075 + 0.5) * 1000) + 100
    boardReadyTimeout = setTimeout(onBoardReady, maxAnimMs)
  }
}

function loadActiveUnits() {
  if (activeUnitsLabel) {
    if (activeUnits.length === 0) {
      activeUnitsLabel.textContent = ""
    } else {
      activeUnitsLabel.textContent = activeUnits
        .map((u) => {
          const seriesPrefix = u.series === "SmartPhonics" ? "SP" : (u.series === "LetsSmile" ? "LS" : u.series)
          return `${seriesPrefix}: L${u.book}: ${u.unitName}`
        })
        .join(" | ")
    }
  }

  if (activeUnits.length === 0) {
    combinedUnitItems = []
    words = []
    images = []
    soundMap = {}
    targetLetters = ""

    if (gameBoard) {
      gameBoard.innerHTML = '<div class="no-units-message">Please select a card unit in settings to start playing!</div>'
      gameBoard.classList.remove("board-animating")
    }
    isBoardReady = true

    disablePlayerDragging(false)

    const scoresContainer = document.getElementById("player-scores-container")
    if (scoresContainer) scoresContainer.style.display = "none"

    updateUnitsURL()
    return
  }

  // Combine unique valid items across all active units
  let combinedItems = []
  activeUnits.forEach((u) => {
    let unitItems = cardLibrary[u.series]?.[u.book]?.[u.unitName]
    if (!unitItems) {
      const resolved = resolveUnitInfo(u)
      if (resolved) {
        u.series = resolved.series
        u.book = resolved.book
        u.unitName = resolved.unitName
        unitItems = cardLibrary[u.series]?.[u.book]?.[u.unitName]
      }
    }
    if (!Array.isArray(unitItems)) return

    const validItems = unitItems.filter((item) => item.word && item.image)
    validItems.forEach((item) => {
      const exists = combinedItems.some(
        (ci) => ci.word === item.word && ci.image === item.image
      )
      if (!exists) {
        combinedItems.push(item)
      }
    })
  })

  combinedUnitItems = combinedItems
  words = combinedItems.map((item) => item.word)
  images = combinedItems.map((item) => item.image)

  soundMap = preloadSoundsArray(combinedUnitItems)

  // Combine target letters from all active units
  let combinedTargetLetters = []
  activeUnits.forEach((u) => {
    let unitItems = cardLibrary[u.series]?.[u.book]?.[u.unitName]
    if (!unitItems) {
      const resolved = resolveUnitInfo(u)
      if (resolved) {
        unitItems = cardLibrary[resolved.series]?.[resolved.book]?.[resolved.unitName]
      }
    }
    let tl = ""
    if (Array.isArray(unitItems)) {
      const metaItem = unitItems.find((item) => item.targetLetters || item.targetSound || item.sound)
      if (metaItem) {
        const raw = metaItem.targetLetters || metaItem.targetSound || metaItem.sound
        if (Array.isArray(raw)) {
          tl = raw.join(", ")
        } else if (typeof raw === "string") {
          tl = raw.trim()
        }
      }
    }
    // Fallback to unit name if no metaItem exists
    if (!tl && u.unitName) {
      const m = u.unitName.match(/:\s*(.+)$/)
      if (m) {
        const candidate = m[1].trim()
        const longVowelMatch = candidate.match(/long\s+vowel\s+([a-z])/i)
        const shortVowelMatch = candidate.match(/short\s+vowel\s+([a-z])/i)
        if (longVowelMatch) {
          tl = `${longVowelMatch[1].toLowerCase()}_e`
        } else if (shortVowelMatch) {
          tl = shortVowelMatch[1].toLowerCase()
        } else if (!/vowel/i.test(candidate)) {
          tl = candidate
        }
      }
    }
    if (tl) {
      combinedTargetLetters.push(tl)
    }
  })
  targetLetters = combinedTargetLetters.join(", ")

  if (activeUnits.length > 0) {
    currentSeries = activeUnits[0].series
    currentBook = activeUnits[0].book
  }

  // Allow up to 50 matches regardless of unique pair count (extras are duplicated)
  pairsInput.max = 50
  pairsInput.min = minPairs

  pairsInput.value = Math.min(maxPairs, 50)

  // Reset the game with new words and images
  resetGame()
  enablePlayerDragging()
}

function updateUnitsURL() {
  const url = new URL(window.location)
  if (activeUnits.length > 0) {
    const unitsParam = activeUnits
      .map((u) => {
        const unitNumber = u.unitName.match(/Unit (\d+)/)?.[1] || "1"
        return `${u.series}|${u.book}|${unitNumber}`
      })
      .join(",")
    url.searchParams.set("units", unitsParam)
  } else {
    url.searchParams.delete("units")
  }

  url.searchParams.delete("series")
  url.searchParams.delete("book")
  url.searchParams.delete("unit")

  window.history.replaceState({}, "", url)
}

function resetGame() {
  stopActiveCardAudio()
  stopAllTurnVoices()

  if (boardReadyTimeout) {
    clearTimeout(boardReadyTimeout)
    boardReadyTimeout = null
  }

  isBoardReady = false
  if (gameBoard) {
    gameBoard.classList.add("board-animating")
    gameBoard.innerHTML = ""
  }

  firstSelected = null
  lockBoard = false
  matchedPairs = 0
  tries = 0
  usedMatchColors = []
  players.forEach((player) => (player.score = 0))
  currentPlayerIndex = 0
  currentTurnCardClicked = false
  currentTurnMatchStreak = 0
  if (pendingWinnerAnnouncementTimeout) {
    clearTimeout(pendingWinnerAnnouncementTimeout)
    pendingWinnerAnnouncementTimeout = null
  }
  updatePlayerScores()
  updateScore()
  createCards()
  precachePlayerTurnAudios()
}

function stopActiveCardAudio() {
  if (activeCardAudio) {
    try {
      activeCardAudio.pause()
      activeCardAudio.currentTime = 0
      activeCardAudio.dispatchEvent(new Event("interrupted"))
    } catch (e) {
      console.error("Error stopping card audio:", e)
    }
    activeCardAudio = null
  }
}

function resetTurn() {
  stopActiveCardAudio()

  if (firstSelected) {
    firstSelected.classList.remove("revealed")
    firstSelected.classList.add("hidden")
    firstSelected = null
  }

  // Also flip any card that is temporarily revealed but not matched
  const revealedCards = gameBoard.querySelectorAll(".card.revealed:not(.matched)")
  revealedCards.forEach((card) => {
    card.classList.remove("revealed")
    card.classList.add("hidden")
  })

  lockBoard = false
}

const verifyApiKey = async (apiKey) => {
  try {
    const response = await fetch("https://api.elevenlabs.io/v1/voices", {
      method: "GET",
      headers: {
        "xi-api-key": apiKey
      }
    })
    return response.ok
  } catch (e) {
    return false
  }
}

const ELEVENLABS_PRONUNCIATION_DICT_ID = "sKcMTMc7IZdOIqGSuKGL"
const ELEVENLABS_PRONUNCIATION_VERSION_ID = "3mTzTQzzgwh88Eo3YcRd"

async function fetchElevenLabsAudio(text, voiceId) {
  const apiKey = localStorage.getItem("elevenlabs_api_key")
  if (!apiKey) return null

  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`
  const payload = {
    text: text,
    model_id: "eleven_v4_turbo",
    voice_settings: {
      stability: 0.5,
      similarity_boost: 0.75,
      speed: 0.85
    },
    pronunciation_dictionary_locators: [
      {
        pronunciation_dictionary_id: ELEVENLABS_PRONUNCIATION_DICT_ID,
        version_id: ELEVENLABS_PRONUNCIATION_VERSION_ID
      }
    ]
  }

  try {
    let response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": apiKey
      },
      body: JSON.stringify(payload)
    })

    // Fallback: if dictionary locator is not accessible on this account, retry without it
    if (!response.ok && payload.pronunciation_dictionary_locators) {
      delete payload.pronunciation_dictionary_locators
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "xi-api-key": apiKey
        },
        body: JSON.stringify(payload)
      })
    }

    if (response.ok) {
      const blob = await response.blob()
      const blobUrl = URL.createObjectURL(blob)
      return new Audio(blobUrl)
    } else {
      console.error(`ElevenLabs generation failed for "${text}":`, response.statusText)
    }
  } catch (e) {
    console.error(`Error generating ElevenLabs audio for "${text}":`, e)
  }
  return null
}

function stopAllTurnVoices() {
  if (playingTurnAudio) {
    try {
      playingTurnAudio.pause()
      playingTurnAudio.currentTime = 0
    } catch (e) {}
    playingTurnAudio = null
  }
  if (playingKeepGoingAudio) {
    try {
      playingKeepGoingAudio.pause()
      playingKeepGoingAudio.currentTime = 0
    } catch (e) {}
    playingKeepGoingAudio = null
  }
  if (typeof window !== "undefined") {
    window.SharedClassSync?.stopWinnerAudio?.()
    window.SharedClassSync?.stopFeedbackAudio?.()
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel()
      } catch (e) {}
    }
  }
}

function getPlayerTurnAudioEntries(playerName) {
  if (typeof window !== "undefined" && window.SharedClassSync?.getPlayerTurnAudioEntries) {
    return window.SharedClassSync.getPlayerTurnAudioEntries(playerName);
  }
  return getPlayerTurnAudioUrls(playerName).map((url) => ({
    url,
    voiceId: null,
    voiceName: null
  }));
}

function getPlayerTurnAudioUrls(playerName) {
  if (typeof window !== "undefined" && window.SharedClassSync?.getPlayerTurnAudioUrls) {
    return window.SharedClassSync.getPlayerTurnAudioUrls(playerName);
  }
  const clean = String(playerName || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
  if (!clean) return [];
  return [
    `https://all-english-media.allenglish.link/audio/players/${clean}_v1.mp3`,
    `https://all-english-media.allenglish.link/audio/players/${clean}_v2.mp3`,
    `https://all-english-media.allenglish.link/audio/players/${clean}_v3.mp3`,
    `https://all-english-media.allenglish.link/audio/players/${clean}_v4.mp3`,
    `https://all-english-media.allenglish.link/audio/players/${clean}_v5.mp3`,
    `https://all-english-media.allenglish.link/audio/players/${clean}_v6.mp3`
  ];
}

function ensurePlayerPreloadedTurnAudios(player) {
  if (!player) return []
  const entries = getPlayerTurnAudioEntries(player.name)
  const existingMeta = Array.isArray(player.preloadedTurnAudioMeta) ? player.preloadedTurnAudioMeta : null
  const existingAudios = Array.isArray(player.preloadedTurnAudios) ? player.preloadedTurnAudios : null
  const isUpToDate = Boolean(
    existingMeta &&
    existingAudios &&
    existingMeta.length === entries.length &&
    existingAudios.length === entries.length &&
    entries.every(
      (entry, idx) =>
        existingMeta[idx]?.url === entry.url &&
        (existingMeta[idx]?.voiceId || null) === (entry.voiceId || null)
    )
  )
  if (!isUpToDate) {
    const nextAudios = []
    const nextMeta = []
    entries.forEach((entry) => {
      try {
        const audio = getOrCreatePreloadedAudio(entry.url)
        if (audio) {
          nextAudios.push(audio)
          nextMeta.push({
            audio,
            url: entry.url,
            voiceId: entry.voiceId || null,
            voiceName: entry.voiceName || null
          })
        }
      } catch (e) {}
    })
    player.preloadedTurnAudios = nextAudios
    player.preloadedTurnAudioMeta = nextMeta
  }
  return player.preloadedTurnAudioMeta || []
}

const dynamicPlayerTurnCache = new Map()
const preloadedTurnHistory = new Map()
const turnPhraseHistory = new Map()
let turnAnnouncementSeq = 0

const TURN_FALLBACK_PHRASE_FNS = [
  (name) => `${name}'s turn!`,
  (name) => `It's ${name}'s turn!`,
  (name) => `Your turn, ${name}!`,
  (name) => `You're up, ${name}!`,
  (name) => `Ready, ${name}? It's your turn!`,
  (name) => `Go for it, ${name}!`
]

function getTurnCycleEntry(historyMap, playerName) {
  const key = String(playerName || "").trim().toLowerCase()
  if (!key) return null
  if (!historyMap.has(key)) {
    historyMap.set(key, {
      playedKeys: new Set(),
      lastKey: null
    })
  }
  return historyMap.get(key)
}

/** Select an unplayed entry for a player, optionally clearing played history once exhausted. */
function selectUnexhaustedEntry(historyMap, playerName, items, getKey, excludeKeys = null, mutate = true) {
  if (!Array.isArray(items) || items.length === 0) return null
  const indexed = items
    .map((item, idx) => ({ item, key: String(getKey(item, idx)) }))
    .filter(({ item, key }) => Boolean(item) && (!excludeKeys || !excludeKeys.has(key)))
  if (indexed.length === 0) return null

  const playerKey = String(playerName || "").trim().toLowerCase()
  const entry = mutate
    ? getTurnCycleEntry(historyMap, playerName)
    : (playerKey ? historyMap.get(playerKey) || null : null)
  if (!entry) {
    return indexed[Math.floor(Math.random() * indexed.length)]
  }

  let candidates = indexed.filter(({ key }) => !entry.playedKeys.has(key))
  if (candidates.length === 0) {
    if (mutate) {
      entry.playedKeys.clear()
    }
    candidates = indexed.filter(({ key }) => key !== entry.lastKey)
    if (candidates.length === 0) {
      candidates = indexed
    }
  }

  return candidates[Math.floor(Math.random() * candidates.length)]
}

/** Pick an unplayed entry for a player, resetting only after all entries are exhausted. */
function pickUnexhaustedEntry(historyMap, playerName, items, getKey, excludeKeys = null) {
  return selectUnexhaustedEntry(historyMap, playerName, items, getKey, excludeKeys, true)
}

/** Preview an unplayed entry for a player without mutating played history. */
function peekUnexhaustedEntry(historyMap, playerName, items, getKey, excludeKeys = null) {
  return selectUnexhaustedEntry(historyMap, playerName, items, getKey, excludeKeys, false)
}

function getDynamicTurnEntry(playerName) {
  const key = String(playerName || "").trim().toLowerCase()
  if (!key) return null
  if (!dynamicPlayerTurnCache.has(key)) {
    dynamicPlayerTurnCache.set(key, {
      audios: [],
      usedVoiceIds: [],
      playedIndices: new Set(),
      lastPlayedIndex: -1,
      pendingPromise: null
    })
  }
  return dynamicPlayerTurnCache.get(key)
}

async function generateNextDynamicTurnAudio(playerName, preferredVoiceId = null) {
  const entry = getDynamicTurnEntry(playerName)
  if (!entry) return null
  if (entry.pendingPromise) return entry.pendingPromise

  const spec = window.SharedClassSync?.getNextDynamicTurnSpec?.(
    playerName,
    entry.usedVoiceIds,
    entry.audios.length,
    preferredVoiceId
  )
  if (!spec) return null

  entry.pendingPromise = (async () => {
    try {
      const audio = await fetchElevenLabsAudio(spec.text, spec.voiceId)
      if (audio) {
        entry.usedVoiceIds.push(spec.voiceId)
        entry.audios.push(audio)
        return audio
      }
    } finally {
      entry.pendingPromise = null
    }
    return null
  })()

  return entry.pendingPromise
}

function pickMatchedVoiceForTurnHandoff(nextPlayer, feedbackCategory) {
  if (!nextPlayer || !feedbackCategory) return null
  const feedbackEntries = window.SharedClassSync?.getFeedbackAudioEntries?.(feedbackCategory) || []
  const feedbackVoiceIds = new Set(feedbackEntries.map((e) => e.voiceId).filter(Boolean))
  if (feedbackVoiceIds.size === 0) return null

  const metaList = ensurePlayerPreloadedTurnAudios(nextPlayer)
  if (metaList.length > 0) {
    const compatible = metaList.filter((item) => item.voiceId && feedbackVoiceIds.has(item.voiceId))
    if (compatible.length > 0) {
      const picked = peekUnexhaustedEntry(
        preloadedTurnHistory,
        nextPlayer.name,
        compatible,
        (item, idx) => item.audio?.src || item.url || idx
      )
      return picked?.item?.voiceId || null
    }
    return null
  }

  const dynamicEntry = getDynamicTurnEntry(nextPlayer.name)
  const apiKey = localStorage.getItem("elevenlabs_api_key")
  const hasUnplayedDynamic = Boolean(
    dynamicEntry && dynamicEntry.audios.some((_, i) => !dynamicEntry.playedIndices.has(i))
  )

  if (apiKey && dynamicEntry && !hasUnplayedDynamic) {
    const spec = window.SharedClassSync?.getNextDynamicTurnSpec?.(
      nextPlayer.name,
      dynamicEntry.usedVoiceIds,
      dynamicEntry.audios.length,
      nextPlayer.voiceId
    )
    if (spec?.voiceId && feedbackVoiceIds.has(spec.voiceId)) {
      return spec.voiceId
    }
  }

  if (dynamicEntry && dynamicEntry.audios.length > 0) {
    let matchingIndices = dynamicEntry.audios
      .map((_, i) => i)
      .filter((i) => !dynamicEntry.playedIndices.has(i) && feedbackVoiceIds.has(dynamicEntry.usedVoiceIds[i]))
    if (matchingIndices.length === 0) {
      matchingIndices = dynamicEntry.audios
        .map((_, i) => i)
        .filter((i) => feedbackVoiceIds.has(dynamicEntry.usedVoiceIds[i]) && i !== dynamicEntry.lastPlayedIndex)
      if (matchingIndices.length === 0) {
        matchingIndices = dynamicEntry.audios
          .map((_, i) => i)
          .filter((i) => feedbackVoiceIds.has(dynamicEntry.usedVoiceIds[i]))
      }
    }
    if (matchingIndices.length > 0) {
      const chosenIdx = matchingIndices[Math.floor(Math.random() * matchingIndices.length)]
      return dynamicEntry.usedVoiceIds[chosenIdx] || null
    }
  }

  return null
}

function pickDynamicTurnAudio(playerName, preferredVoiceId = null) {
  const entry = getDynamicTurnEntry(playerName)
  if (!entry || entry.audios.length === 0) return null

  let candidates = []
  if (preferredVoiceId) {
    candidates = entry.audios
      .map((_, i) => i)
      .filter((i) => !entry.playedIndices.has(i) && entry.usedVoiceIds[i] === preferredVoiceId)
    if (candidates.length === 0) {
      candidates = entry.audios
        .map((_, i) => i)
        .filter((i) => entry.usedVoiceIds[i] === preferredVoiceId)
    }
  }

  if (candidates.length === 0) {
    candidates = entry.audios.map((_, i) => i).filter((i) => !entry.playedIndices.has(i))
    if (candidates.length === 0) {
      entry.playedIndices.clear()
      candidates = entry.audios.map((_, i) => i).filter((i) => i !== entry.lastPlayedIndex)
      if (candidates.length === 0) candidates = [0]
    }
  }

  const chosenIdx = candidates[Math.floor(Math.random() * candidates.length)]
  entry.playedIndices.add(chosenIdx)
  entry.lastPlayedIndex = chosenIdx
  return entry.audios[chosenIdx]
}

function clearDynamicTurnCache() {
  for (const entry of dynamicPlayerTurnCache.values()) {
    for (const audio of entry.audios) {
      if (audio?.src && audio.src.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(audio.src)
        } catch (e) {}
      }
    }
  }
  dynamicPlayerTurnCache.clear()
}

const announceCurrentPlayerTurn = async (isAutomatic = true, options = {}) => {
  if (isAutomatic && !isNarratorEnabled) return
  if (players.length === 0) return

  const activePlayer = players[currentPlayerIndex]
  if (!activePlayer) return

  const targetPlayerIndex = currentPlayerIndex
  const preferredVoiceId = options?.preferredVoiceId || null

  // If automatic and player clicked a card before the announcement is made, skip it
  if (isAutomatic && currentTurnCardClicked) return

  const mySeq = ++turnAnnouncementSeq
  stopAllTurnVoices()

  const shouldAbortTurnAnnouncement = () =>
    mySeq !== turnAnnouncementSeq ||
    (isAutomatic && (currentTurnCardClicked || currentPlayerIndex !== targetPlayerIndex))

  // 1. Try pre-recorded CDN audio variation (exhaust all variations before repeating)
  const turnAudioMeta = ensurePlayerPreloadedTurnAudios(activePlayer)

  if (turnAudioMeta.length > 0) {
    const failedKeys = new Set()
    const historyEntry = getTurnCycleEntry(preloadedTurnHistory, activePlayer.name)

    while (failedKeys.size < turnAudioMeta.length) {
      const preferredPool = preferredVoiceId
        ? turnAudioMeta.filter(
            (m, idx) => m.voiceId === preferredVoiceId && !failedKeys.has(String(m.audio?.src || m.url || idx))
          )
        : []
      const pool = preferredPool.length > 0 ? preferredPool : turnAudioMeta
      const picked = pickUnexhaustedEntry(
        preloadedTurnHistory,
        activePlayer.name,
        pool,
        (m, idx) => m.audio?.src || m.url || idx,
        failedKeys
      )
      if (!picked?.item?.audio) break
      if (shouldAbortTurnAnnouncement()) return

      const candidateAudio = picked.item.audio
      const candidateKey = picked.key
      const hadPlayedKey = historyEntry ? historyEntry.playedKeys.has(candidateKey) : false
      const prevLastKey = historyEntry ? historyEntry.lastKey : null

      if (historyEntry) {
        historyEntry.playedKeys.add(candidateKey)
        historyEntry.lastKey = candidateKey
      }

      candidateAudio.currentTime = 0
      playingTurnAudio = candidateAudio

      try {
        await candidateAudio.play()
        return
      } catch (e) {
        if (e?.name === "AbortError" || shouldAbortTurnAnnouncement()) return
        if (historyEntry) {
          if (!hadPlayedKey) historyEntry.playedKeys.delete(candidateKey)
          historyEntry.lastKey = prevLastKey
        }
        failedKeys.add(candidateKey)
        // Fall back gracefully if CDN audio is unreachable or not yet downloaded
        console.debug("Pre-recorded audio playback fallback:", e.message)
      }
    }
  }

  // 2. Fallback: lazy multi-variation ElevenLabs caching (Option B)
  const apiKey = localStorage.getItem("elevenlabs_api_key")
  const dynamicEntry = getDynamicTurnEntry(activePlayer.name)
  const hasUnplayedDynamic = Boolean(
    dynamicEntry && dynamicEntry.audios.some((_, i) => !dynamicEntry.playedIndices.has(i))
  )

  if (apiKey && dynamicEntry && !hasUnplayedDynamic) {
    const nextAudio = await generateNextDynamicTurnAudio(activePlayer.name, activePlayer.voiceId)
    if (shouldAbortTurnAnnouncement()) return
    if (nextAudio) {
      const newIdx = dynamicEntry.audios.indexOf(nextAudio)
      if (newIdx !== -1) {
        dynamicEntry.playedIndices.add(newIdx)
        dynamicEntry.lastPlayedIndex = newIdx
      }
      nextAudio.currentTime = 0
      playingTurnAudio = nextAudio
      nextAudio.play().catch((e) => {
        if (e?.name !== "AbortError") console.error("Error playing turn audio:", e)
      })
      // Warm up next variation in the background for the player's next turn
      generateNextDynamicTurnAudio(activePlayer.name, activePlayer.voiceId).catch(() => {})
      return
    }
  }

  const cachedDynamic = pickDynamicTurnAudio(activePlayer.name, preferredVoiceId)
  if (cachedDynamic) {
    if (shouldAbortTurnAnnouncement()) return
    cachedDynamic.currentTime = 0
    playingTurnAudio = cachedDynamic
    cachedDynamic.play().catch((e) => {
      if (e?.name !== "AbortError") console.error("Error playing turn audio:", e)
    })
    if (apiKey) {
      generateNextDynamicTurnAudio(activePlayer.name, activePlayer.voiceId).catch(() => {})
    }
    return
  }

  // 3. Final Fallback: Web Speech API
  if (typeof window !== "undefined" && window.speechSynthesis) {
    if (shouldAbortTurnAnnouncement()) return
    try {
      window.speechSynthesis.cancel()
      const pickedPhrase = pickUnexhaustedEntry(
        turnPhraseHistory,
        activePlayer.name,
        TURN_FALLBACK_PHRASE_FNS,
        (_, idx) => idx
      )
      let phrase = `${activePlayer.name}'s turn!`
      if (pickedPhrase) {
        const phraseHistory = getTurnCycleEntry(turnPhraseHistory, activePlayer.name)
        if (phraseHistory) {
          phraseHistory.playedKeys.add(pickedPhrase.key)
          phraseHistory.lastKey = pickedPhrase.key
        }
        phrase = pickedPhrase.item(activePlayer.name)
      }
      const utterance = new SpeechSynthesisUtterance(phrase)
      utterance.rate = 0.9
      window.speechSynthesis.speak(utterance)
    } catch (e) {
      console.error("SpeechSynthesis error:", e)
    }
  }
}

async function precachePlayerTurnAudios() {
  if (players.length === 0) return

  try {
    await window.SharedClassSync?.loadPlayerAudioManifest?.()
  } catch (e) {}

  if (players.length === 0) return

  // 1. Preload pre-recorded CDN audio variations for all players
  for (const player of players) {
    ensurePlayerPreloadedTurnAudios(player)
  }

  // 2. Fallback: Lazy-seed variation #1 via ElevenLabs only for players without pre-recorded CDN audio
  const apiKey = localStorage.getItem("elevenlabs_api_key")
  if (!apiKey) return

  for (const player of players) {
    if (player.preloadedTurnAudios && player.preloadedTurnAudios.length > 0) continue
    const entry = getDynamicTurnEntry(player.name)
    if (entry && entry.audios.length === 0) {
      await generateNextDynamicTurnAudio(player.name, player.voiceId)
    }
  }
}

const keepGoingAudioFiles = voiceList.flatMap((voiceId) => [
  `audio/keep_going/${voiceId}_v1.mp3`,
  `audio/keep_going/${voiceId}_v2.mp3`,
  `audio/keep_going/${voiceId}_v3.mp3`
])

const streak1AudioFiles = voiceList.map((voiceId) => `audio/streaks/${voiceId}_streak1.mp3`)
const streak2AudioFiles = voiceList.map((voiceId) => `audio/streaks/${voiceId}_streak2.mp3`)
const streak3AudioFiles = voiceList.map((voiceId) => `audio/streaks/${voiceId}_streak3.mp3`)
const streak4AudioFiles = voiceList.map((voiceId) => `audio/streaks/${voiceId}_streak4.mp3`)

const KEEP_GOING_POOLS = {
  1: [...keepGoingAudioFiles, ...streak1AudioFiles],
  2: [...streak2AudioFiles, ...streak3AudioFiles],
  3: [...streak3AudioFiles, ...streak4AudioFiles]
}

const unavailableKeepGoingFiles = new Set()
const remainingKeepGoingByTier = new Map([
  [1, []],
  [2, []],
  [3, []]
])
const nextKeepGoingByTier = new Map()

function getKeepGoingTier(streakCount = 1) {
  if (streakCount >= 3) return 3
  if (streakCount === 2) return 2
  return 1
}

function getNextKeepGoingAudioPath(tier = 1) {
  const localPool = KEEP_GOING_POOLS[tier] || KEEP_GOING_POOLS[1]
  let sharedPool = []
  if (typeof window !== "undefined" && window.SharedClassSync?.getFeedbackAudioUrls) {
    if (tier === 2) {
      sharedPool = window.SharedClassSync.getFeedbackAudioUrls("streak", ["two_in_a_row", "on_a_roll"])
    } else if (tier === 3) {
      sharedPool = window.SharedClassSync.getFeedbackAudioUrls("streak", ["three_in_a_row", "unstoppable", "what_a_streak", "on_fire"])
    }
  }
  const sourcePool = [...localPool, ...sharedPool]
  const availableFiles = sourcePool.filter((path) => !unavailableKeepGoingFiles.has(path))
  if (availableFiles.length === 0) return null

  let remaining = remainingKeepGoingByTier.get(tier) || []
  if (remaining.length === 0) {
    remaining = [...availableFiles]
    remainingKeepGoingByTier.set(tier, remaining)
  }
  const randomIndex = Math.floor(Math.random() * remaining.length)
  return remaining.splice(randomIndex, 1)[0]
}

function precacheNextKeepGoingAudio(tier = 1) {
  if (nextKeepGoingByTier.has(tier)) return
  const audioPath = getNextKeepGoingAudioPath(tier)
  if (!audioPath) return

  const audio = new Audio(audioPath)

  // Gracefully handle missing files or 404s so an absent file never breaks playback
  audio.addEventListener(
    "error",
    () => {
      console.warn(`Keep-going audio unavailable (${audioPath}). Removing from pool.`)
      unavailableKeepGoingFiles.add(audioPath)
      const remaining = (remainingKeepGoingByTier.get(tier) || []).filter((p) => p !== audioPath)
      remainingKeepGoingByTier.set(tier, remaining)
      if (nextKeepGoingByTier.get(tier) === audio) {
        nextKeepGoingByTier.delete(tier)
        precacheNextKeepGoingAudio(tier)
      }
    },
    { once: true }
  )

  audio.load()
  nextKeepGoingByTier.set(tier, audio)
}

async function playKeepGoingAnnouncement(streakCount = 1) {
  if (!isNarratorEnabled) return

  // If a card was clicked before the announcement starts, skip it
  if (currentTurnCardClicked) return

  let tier = getKeepGoingTier(streakCount)
  if (!nextKeepGoingByTier.has(tier)) {
    precacheNextKeepGoingAudio(tier)
  }

  let currentAudio = nextKeepGoingByTier.get(tier) || null
  nextKeepGoingByTier.delete(tier)

  // Fallback to tier 1 if higher tier files are unavailable
  if (!currentAudio && tier > 1) {
    tier = 1
    if (!nextKeepGoingByTier.has(1)) {
      precacheNextKeepGoingAudio(1)
    }
    currentAudio = nextKeepGoingByTier.get(1) || null
    nextKeepGoingByTier.delete(1)
  }

  // Immediately pre-cache the next clip for this tier and warm the next tier
  precacheNextKeepGoingAudio(tier)
  if (tier < 3) {
    precacheNextKeepGoingAudio(tier + 1)
  }

  if (!currentAudio) return

  playingKeepGoingAudio = currentAudio
  try {
    currentAudio.currentTime = 0
  } catch (e) {}

  // Final check before playing
  if (currentTurnCardClicked) return

  try {
    await currentAudio.play()
  } catch (e) {
    if (e.name !== "AbortError") {
      console.warn("Could not play 'Keep going!' audio (skipped):", e.message)
    }
  }
}

function resetCachedVoices() {
  players.forEach((player) => {
    if (player.turnAudio) {
      try {
        URL.revokeObjectURL(player.turnAudio.src)
      } catch (e) {}
      player.turnAudio = null
    }
  })
  clearDynamicTurnCache()
  preloadedTurnHistory.clear()
  turnPhraseHistory.clear()
  if (nextKeepGoingAudio) {
    try {
      nextKeepGoingAudio.pause()
      nextKeepGoingAudio.currentTime = 0
    } catch (e) {}
    nextKeepGoingAudio = null
  }
  precacheNextKeepGoingAudio()
}

function updatePlayerNames() {
  const playerNameInput = document.getElementById("player-names-input")
  const input = playerNameInput.value

  // Save the raw input to localStorage
  localStorage.setItem("playerNamesInput", input)

  // Split by comma or newline and clean up whitespace
  const names = input
    .split(/[,\n]/)
    .map((name) => name.trim())
    .filter((name) => name.length > 0)

  // Update players array
  players = names.map((name, index) => ({
    name,
    score: 0,
    voiceId: voiceList[index % voiceList.length],
    turnAudio: null
  }))
  currentPlayerIndex = 0
  initializePlayerStats()
  updatePlayerScores()
  enablePlayerDragging()
  precachePlayerTurnAudios()

  // Save to shared active session
  saveActiveSessionPlayers(names)

  // Close the settings sidebar
  const sidebar = document.getElementById("settings-sidebar")
  const overlay = document.getElementById("sidebar-overlay")
  if (sidebar && overlay) {
    sidebar.classList.remove("open")
    overlay.classList.remove("open")
  }

  return true
}

// Load saved names when the page loads
function loadSavedPlayerNames() {
  let names = []
  const sharedActive = localStorage.getItem(SHARED_ACTIVE_PLAYERS_KEY)
  const playerNameInput = document.getElementById("player-names-input")

  if (sharedActive) {
    try {
      const parsed = JSON.parse(sharedActive)
      if (Array.isArray(parsed) && parsed.length > 0) {
        names = parsed
        if (playerNameInput) {
          playerNameInput.value = names.join(", ")
        }
      }
    } catch (e) {
      console.error("Error parsing shared active players:", e)
    }
  }

  // Fallback to legacy playerNamesInput
  if (names.length === 0) {
    const savedInput = localStorage.getItem("playerNamesInput")
    if (savedInput) {
      if (playerNameInput) {
        playerNameInput.value = savedInput
      }
      names = savedInput
        .split(/[,\n]/)
        .map((name) => name.trim())
        .filter((name) => name.length > 0)
    }
  }

  if (names.length > 0) {
    players = names.map((name, index) => ({
      name,
      score: 0,
      voiceId: voiceList[index % voiceList.length],
      turnAudio: null
    }))
    currentPlayerIndex = 0
    initializePlayerStats()
    updatePlayerScores()
    precachePlayerTurnAudios()
  }
}

// Load saved rules preference
function loadSavedRulesPreference() {
  const savedPreference = localStorage.getItem("matchingGameKeepTurn")
  const rulesButton = document.getElementById("rules-button")
  if (savedPreference !== null) {
    keepTurnOnMatch = savedPreference === "true"
  } else {
    keepTurnOnMatch = true
  }
  if (rulesButton) {
    rulesButton.classList.toggle("off", !keepTurnOnMatch)
    rulesButton.textContent = `Bonus Turns: ${keepTurnOnMatch ? "On" : "Off"}`
  }
}

function updateScore() {
  triesDisplay.textContent = `Tries: ${tries}`
}

function updatePlayerScores() {
  const scoresContainer = document.getElementById("player-scores-container")
  if (players.length === 0) {
    if (scoresContainer) scoresContainer.style.display = "none"
    return
  }

  if (scoresContainer) scoresContainer.style.display = "flex"
  const scoresDiv = document.getElementById("player-scores")
  scoresDiv.style.display = "flex"

  const currentElements = Array.from(scoresDiv.children)
  const playersHaveChanged =
    currentElements.length !== players.length ||
    currentElements.some(
      (element) => !players.find((p) => p.name === element.dataset.playerName)
    )

  if (playersHaveChanged) {
    scoresDiv.innerHTML = ""
    players.forEach((player, index) => {
      const playerScore = document.createElement("div")
      playerScore.dataset.playerName = player.name
      playerScore.className = "player-card"
      if (index === currentPlayerIndex) {
        playerScore.classList.add("current-player")
        playerScore.setAttribute("role", "button")
        playerScore.setAttribute("tabindex", "0")
        playerScore.setAttribute("aria-label", `Replay ${player.name}'s turn announcement`)
      }


      // Create info wrapper
      const info = document.createElement("div")
      info.className = "player-info"

      const nameSpan = document.createElement("span")
      nameSpan.className = "player-name"
      nameSpan.textContent = player.name
      info.appendChild(nameSpan)

      const scoreSpan = document.createElement("span")
      scoreSpan.className = "player-score"
      scoreSpan.textContent = player.score
      info.appendChild(scoreSpan)

      playerScore.appendChild(info)

      // Create drag handle
      const dragHandle = document.createElement("span")
      dragHandle.className = "drag-handle"
      dragHandle.innerHTML = "⋮⋮"
      dragHandle.style.display = isDraggingEnabled ? "inline-block" : "none"
      playerScore.appendChild(dragHandle)

      scoresDiv.appendChild(playerScore)
    })

    if (isDraggingEnabled) {
      enablePlayerDragging()
    }
  } else {
    players.forEach((player, index) => {
      const playerElement = scoresDiv.querySelector(
        `[data-player-name="${player.name}"]`
      )
      if (playerElement) {
        // Update score
        const scoreSpan = playerElement.querySelector(".player-score")
        if (scoreSpan && scoreSpan.textContent !== player.score.toString()) {
          scoreSpan.textContent = player.score
          // Add quick pop/scale micro-animation
          scoreSpan.animate([
            { transform: "scale(1)" },
            { transform: "scale(1.3)", color: "var(--button-background)" },
            { transform: "scale(1)" }
          ], { duration: 300, easing: "ease-out" })
        }

        // Update active class
        const wasCurrent = playerElement.classList.contains("current-player")
        const isCurrent = index === currentPlayerIndex
        
        if (isCurrent && !wasCurrent) {
          playerElement.classList.add("current-player")
          playerElement.setAttribute("role", "button")
          playerElement.setAttribute("tabindex", "0")
          playerElement.setAttribute("aria-label", `Replay ${player.name}'s turn announcement`)
          // Animation when becoming active
          playerElement.animate([
            { transform: "scale(1)" },
            { transform: "scale(1.08)" },
            { transform: "scale(1.05)" }
          ], { duration: 250, easing: "ease-out" })
        } else if (!isCurrent && wasCurrent) {
          playerElement.classList.remove("current-player")
          playerElement.removeAttribute("role")
          playerElement.removeAttribute("tabindex")
          playerElement.removeAttribute("aria-label")
        }

        // Update drag handle visibility
        const dragHandle = playerElement.querySelector(".drag-handle")
        if (dragHandle) {
          dragHandle.style.display = isDraggingEnabled ? "inline-block" : "none"
        }

        // Restore drag/draggable state
        const wasDraggable = playerElement.classList.contains("draggable")
        if (isDraggingEnabled && !wasDraggable) {
          playerElement.classList.add("draggable")
          playerElement.draggable = true
        } else if (!isDraggingEnabled && wasDraggable) {
          playerElement.classList.remove("draggable")
          playerElement.draggable = false
        }

        scoresDiv.appendChild(playerElement)
      }
    })
  }
}

function triggerConfetti() {
  const canvas = document.createElement("canvas")
  canvas.style.position = "fixed"
  canvas.style.top = "0"
  canvas.style.left = "0"
  canvas.style.width = "100%"
  canvas.style.height = "100%"
  canvas.style.pointerEvents = "none"
  canvas.style.zIndex = "9999"
  document.body.appendChild(canvas)

  const ctx = canvas.getContext("2d")
  let width = (canvas.width = window.innerWidth)
  let height = (canvas.height = window.innerHeight)

  const handleResize = () => {
    width = canvas.width = window.innerWidth
    height = canvas.height = window.innerHeight
  }
  window.addEventListener("resize", handleResize)

  const colors = ["#ff5964", "#35a7ff", "#ffe74c", "#38b000", "#ff9f1c", "#e0aaff"]
  const particles = []

  for (let i = 0; i < 150; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * -height - 20,
      r: Math.random() * 6 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      tilt: Math.random() * 10 - 5,
      tiltAngleIncremental: Math.random() * 0.07 + 0.02,
      tiltAngle: 0,
      speed: Math.random() * 3 + 2
    })
  }

  let animationFrameId
  const startTime = Date.now()

  function draw() {
    ctx.clearRect(0, 0, width, height)

    if (Date.now() - startTime > 5000) {
      window.removeEventListener("resize", handleResize)
      if (canvas.parentNode) {
        document.body.removeChild(canvas)
      }
      cancelAnimationFrame(animationFrameId)
      return
    }

    particles.forEach((p) => {
      p.tiltAngle += p.tiltAngleIncremental
      p.y += p.speed
      p.x += Math.sin(p.tiltAngle) * 0.5

      ctx.beginPath()
      ctx.lineWidth = p.r
      ctx.strokeStyle = p.color
      ctx.moveTo(p.x + p.tilt + p.r / 2, p.y)
      ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2)
      ctx.stroke()
    })

    animationFrameId = requestAnimationFrame(draw)
  }

  draw()
}

function showCompletionModal(tries) {
  const modal = document.getElementById("completion-modal")
  const modalScores = document.getElementById("modal-player-scores")
  const finalScore = document.getElementById("final-score")
  finalScore.textContent = tries
  const statsDiv = document.createElement("div")
  statsDiv.className = "stats-container"

  // Helper function to create table
  function createStatsTable(title, players, statsType) {
    const tableWrapper = document.createElement("div")
    tableWrapper.className = "table-wrapper"

    const tableTitle = document.createElement("h3")
    tableTitle.textContent = title
    tableWrapper.appendChild(tableTitle)

    const table = document.createElement("table")
    table.className = "stats-table"

    const headerRow = document.createElement("tr")
    headerRow.innerHTML = `
        <th></th>
        <th>Wins</th>
        <th>Matches Found</th>
        ${statsType === "allTime" ? "<th>Games Played</th>" : ""}
    `
    table.appendChild(headerRow)

    players.forEach((player) => {
      const stats = playerStats.players[player.name]
      if (stats) {
        const row = document.createElement("tr")
        row.innerHTML = `
                <td class="player-name-cell">${player.name}</td>
                <td>${
                  statsType === "allTime"
                    ? stats.allTime.gamesWon
                    : stats.session.sessionGamesWon
                }</td>
                <td>${
                  statsType === "allTime"
                    ? stats.allTime.totalMatchesFound
                    : stats.session.sessionMatchesFound
                }</td>
                ${
                  statsType === "allTime"
                    ? `<td>${stats.allTime.gamesPlayed}</td>`
                    : ""
                }
            `
        table.appendChild(row)
      }
    })

    tableWrapper.appendChild(table)
    return tableWrapper
  }

  // Only show player scores if players array exists and has entries
  if (players && players.length > 0) {
    // Clear and update modal scores
    modalScores.innerHTML = ""

    // Sort players by score in descending order
    let sortedPlayers = [...players].sort((a, b) => b.score - a.score)

    // Get the highest score
    const highestScore = sortedPlayers[0].score

    updateStatsAfterWin(highestScore)

    // Add each player's score to the modal
    sortedPlayers.forEach((player) => {
      const playerScore = document.createElement("div")
      playerScore.className = "modal-player-score"

      // Add winner-name class to all players with the highest score
      if (player.score === highestScore) {
        playerScore.classList.add("winner-name")

        // Create trophy icon
        const trophyIcon = document.createElement("span")
        trophyIcon.className = "trophy-icon"
        trophyIcon.innerHTML = "🏆" // Unicode trophy emoji

        // Create a wrapper for the name and trophy
        const playerNameWrapper = document.createElement("span")
        playerNameWrapper.appendChild(trophyIcon)
        playerNameWrapper.appendChild(
          document.createTextNode(` ${player.name}`)
        )

        playerScore.textContent = "" // Clear previous text
        playerScore.appendChild(playerNameWrapper)
        playerScore.innerHTML += `: ${player.score}`
      } else {
        playerScore.textContent = `${player.name}: ${player.score}`
      }

      modalScores.appendChild(playerScore)
    })

    // Sort players by session score, then session matches found in descending order
    sortedPlayers = [...players].sort((a, b) => {
      const statsA = playerStats.players[a.name].session
      const statsB = playerStats.players[b.name].session

      // First compare session wins
      if (statsB.sessionGamesWon !== statsA.sessionGamesWon) {
        return statsB.sessionGamesWon - statsA.sessionGamesWon
      }

      // If wins are tied, compare matches found
      return statsB.sessionMatchesFound - statsA.sessionMatchesFound
    })

    // Create and append session stats table
    statsDiv.appendChild(
      createStatsTable("Session Stats", sortedPlayers, "session")
    )

    // Sort players by all time score, then all time matches found in descending order
    sortedPlayers = [...players].sort((a, b) => {
      const statsA = playerStats.players[a.name].allTime
      const statsB = playerStats.players[b.name].allTime

      // First compare session wins
      if (statsB.gamesWon !== statsA.gamesWon) {
        return statsB.gamesWon - statsA.gamesWon
      }

      // If wins are tied, compare matches found
      return statsB.totalMatchesFound - statsA.totalMatchesFound
    })

    // Create and append all-time stats table
    // statsDiv.appendChild(
    //   createStatsTable("All-Time Stats", sortedPlayers, "allTime")
    // )

    modalScores.appendChild(statsDiv)

    // Show the scores section
    modalScores.closest(".modal-scores").style.display = "block"
  } else {
    // Hide the scores section if no players
    modalScores.closest(".modal-scores").style.display = "none"
  }

  // Show modal with animation
  setTimeout(() => {
    modal.classList.add("visible")
  }, 600)
}

function hideCompletionModal() {
  const modal = document.getElementById("completion-modal")
  modal.classList.remove("visible")
}

gameBoard.addEventListener("click", async function (event) {
  const target = event.target
  if (target instanceof HTMLElement) {
    const clicked = target.closest(".card")
    if (!clicked || clicked.classList.contains("revealed") || !isBoardReady || lockBoard) return

    // Immediately flag that a card was clicked this turn and stop any active turn announcement!
    currentTurnCardClicked = true
    stopAllTurnVoices()

    // Hide reordering buttons on first card click
    if (isDraggingEnabled) {
      disablePlayerDragging(false)
    }

    clicked.classList.remove("hidden")
    clicked.classList.add("revealed")

    // Get the clicked content (word or image path)
    const clickedContent = clicked.dataset.content

    // Find the corresponding item in combinedUnitItems
    const soundItem = combinedUnitItems.find(
      (item) => item.word === clickedContent || item.image === clickedContent
    )

    if (soundItem) {
      lockBoard = true
      try {
        const isImageCard =
          clickedContent.includes(".jpg") ||
          clickedContent.includes(".png") ||
          clickedContent.includes(".jpeg") ||
          clickedContent.includes(".webp")

        const wordVoiceMode = (document.getElementById("word-voice-mode-select")?.value || localStorage.getItem("word_voice_mode") || "mixed").toLowerCase()
        const trimmedWord = (soundItem.word || "").trim()
        const isSingleLetterWord =
          trimmedWord.length <= 1 ||
          (/^([A-Z])[a-z]$/.test(trimmedWord) && trimmedWord[0].toLowerCase() === trimmedWord[1]) ||
          Boolean(soundItem.sound && soundItem.sound.includes("SingleLetters/"))
        const isLocalLetsSmile =
          currentSeries === "LetsSmile" ||
          Boolean(soundItem.sound && /^(\.\/)?data\/LetsSmile\//i.test(soundItem.sound))

        // For Smart Phonics 1, images and words have different sounds
        if (
          currentBook === "1" &&
          currentSeries === "SmartPhonics" &&
          isImageCard &&
          soundItem.imageSound
        ) {
          // Play the image vocabulary sound (with multi-voice support)
          const vocab = soundItem.imageSound.split("/").pop().replace(/\.mp3$/i, "")
          let candidateUrls = [soundItem.imageSound]
          if (typeof window !== "undefined" && window.SharedClassSync?.getWordAudioUrls) {
            candidateUrls = window.SharedClassSync.getWordAudioUrls(vocab, { officialUrl: soundItem.imageSound, mode: wordVoiceMode })
          }
          await playCardAudioWithFallback(candidateUrls, soundMap[soundItem.image])
        } else if (!isSingleLetterWord && !isLocalLetsSmile && trimmedWord.length > 1) {
          // Play word sound (with multi-voice support)
          let candidateUrls = soundItem.sound ? [soundItem.sound] : []
          if (typeof window !== "undefined" && window.SharedClassSync?.getWordAudioUrls) {
            candidateUrls = window.SharedClassSync.getWordAudioUrls(soundItem.word, { officialUrl: soundItem.sound, mode: wordVoiceMode })
          }
          await playCardAudioWithFallback(candidateUrls, soundMap[soundItem.word])
        } else {
          // Play the regular single-letter sound (Aa..Zz), local LetsSmile audio, or fallback
          const directAudio = soundMap[soundItem.word] || (soundItem.sound ? new Audio(soundItem.sound) : null)
          if (directAudio) {
            directAudio.currentTime = 0
            activeCardAudio = directAudio
            await playSound(directAudio)
          }
        }
      } catch (err) {
        console.error("Error playing card audio:", err)
      } finally {
        activeCardAudio = null
        lockBoard = false
      }
    }

    // Check if the card was reset or removed from board while audio was playing
    if (clicked.classList.contains("hidden") || !clicked.isConnected || !gameBoard.contains(clicked)) return

    // Clean up firstSelected if it became disconnected
    if (firstSelected && (!firstSelected.isConnected || !gameBoard.contains(firstSelected))) {
      firstSelected = null
    }

    if (!firstSelected) {
      firstSelected = clicked
    } else {
      lockBoard = true // Prevent more clicks until this check is done
      try {
        tries++
        updateScore()
        let nextPlayer = false
        let changePlayerPromise = Promise.resolve()
        let matchedHandoffVoiceId = null
        const upcomingPlayerIndex = players.length > 0 ? (currentPlayerIndex + 1) % players.length : -1
        const upcomingPlayer =
          upcomingPlayerIndex !== -1 && upcomingPlayerIndex !== currentPlayerIndex
            ? players[upcomingPlayerIndex]
            : null

        const playHandoffFeedback = async (category) => {
          if (!isNarratorEnabled || currentTurnCardClicked) return false
          await Promise.all([
            window.SharedClassSync?.loadPlayerAudioManifest?.().catch(() => {}),
            window.SharedClassSync?.loadFeedbackAudioManifest?.().catch(() => {})
          ])
          if (!isNarratorEnabled || currentTurnCardClicked) return false
          if (upcomingPlayer && currentPlayerIndex !== upcomingPlayerIndex) return false
          matchedHandoffVoiceId = upcomingPlayer
            ? pickMatchedVoiceForTurnHandoff(upcomingPlayer, category)
            : null
          return window.SharedClassSync?.playFeedbackAudio?.(category, {
            enabled: true,
            voiceId: matchedHandoffVoiceId
          })
        }

        if (isMatch(firstSelected, clicked)) {
          // Play match sound
          const matchSoundPromise = playSound(matchSound)
          firstSelected = null
          matchedPairs += 1 // Increment the matched pair count
          currentTurnMatchStreak += 1
          const streakForAnnouncement = currentTurnMatchStreak
          if (players[currentPlayerIndex]) {
            updateStatsForMatch(players[currentPlayerIndex].name)
          }

          currentTurnCardClicked = false

          // Check if the game is complete
          if (matchedPairs === numPairs) {
            // Play completion sound
            playSound(completeSound)
            triggerConfetti()
            showCompletionModal(tries)
            if (isNarratorEnabled && players && players.length > 0) {
              const highestScore = Math.max(...players.map((p) => p.score || 0))
              const winnerNames = players
                .filter((p) => (p.score || 0) === highestScore)
                .map((p) => p.name)
              if (pendingWinnerAnnouncementTimeout) {
                clearTimeout(pendingWinnerAnnouncementTimeout)
              }
              pendingWinnerAnnouncementTimeout = setTimeout(() => {
                pendingWinnerAnnouncementTimeout = null
                if (matchedPairs === numPairs && isNarratorEnabled) {
                  window.SharedClassSync?.playWinnerAnnouncement?.(winnerNames, { enabled: true })
                }
              }, 900)
            }
          } else if (!keepTurnOnMatch) {
            currentTurnMatchStreak = 0
            nextPlayer = true
            changePlayerPromise = matchSoundPromise.then(() => playHandoffFeedback("praise"))
          } else {
            // Play ElevenLabs streak / "Keep going!" callout after match sound finishes
            matchSoundPromise.then(() => {
              playKeepGoingAnnouncement(streakForAnnouncement)
            })
          }
        } else {
          currentTurnMatchStreak = 0
          // Reset the sound to the beginning, so it plays if a match is tried quickly
          wrongSound.currentTime = 0
          const wrongSoundPromise = playSound(wrongSound)
          firstSelected.classList.remove("revealed")
          firstSelected.classList.add("hidden")
          clicked.classList.remove("revealed")
          clicked.classList.add("hidden")

          firstSelected = null

          nextPlayer = true
          const shouldPlayTryAgain = isNarratorEnabled && players.length > 0 && Math.random() < 0.25
          changePlayerPromise = shouldPlayTryAgain
            ? wrongSoundPromise.then(() => playHandoffFeedback("try_again"))
            : wrongSoundPromise
        }
        // change to next player
        if (nextPlayer && players.length > 0) {
          currentTurnMatchStreak = 0
          const prevIndex = currentPlayerIndex
          currentPlayerIndex = (currentPlayerIndex + 1) % players.length
          if (currentPlayerIndex !== prevIndex) {
            currentTurnCardClicked = false
            changePlayerPromise.then(() => {
              if (!currentTurnCardClicked) {
                announceCurrentPlayerTurn(true, { preferredVoiceId: matchedHandoffVoiceId })
              }
            })
          }
        }
        updatePlayerScores()
      } finally {
        lockBoard = false
      }
    }
  }
})

// Add event listener for the max Matches input
pairsInput.addEventListener("change", (e) => {
  let value = parseInt(e.target.value)
  const min = parseInt(pairsInput.min) || minPairs
  const max = parseInt(pairsInput.max) || 8

  if (isNaN(value)) {
    value = max
  }
  if (value < min) value = min
  if (value > max) value = max

  pairsInput.value = value
  maxPairs = value
  resetGame()
})

// Add event listener for the Play Again button
document.getElementById("play-again-btn").addEventListener("click", () => {
  hideCompletionModal()
  resetGame()
  enablePlayerDragging()
})

// Add escape key support
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    // close the modal
    hideCompletionModal()

    // reset current turn
    resetTurn()
  }

  if (e.key === "Backspace") {
    // Don't trigger if the user is typing in an input, textarea, or select element
    const tag = e.target.tagName
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return
    }

    resetTurn()

    if (players.length > 0) {
      const prevIndex = currentPlayerIndex
      currentPlayerIndex = (currentPlayerIndex - 1 + players.length) % players.length
      if (currentPlayerIndex !== prevIndex) {
        currentTurnCardClicked = false
        announceCurrentPlayerTurn()
      }
      updatePlayerScores()
    }
  }
})

// Allow clicking outside the modal to close it
document.getElementById("completion-modal").addEventListener("click", (e) => {
  if (e.target.id === "completion-modal") {
    hideCompletionModal()
  }
})

document.addEventListener("DOMContentLoaded", async () => {
  const settingsSidebar = document.getElementById("settings-sidebar")
  const sidebarOverlay = document.getElementById("sidebar-overlay")

  const closeSidebar = () => {
    if (settingsSidebar && sidebarOverlay) {
      settingsSidebar.classList.remove("open")
      sidebarOverlay.classList.remove("open")
    }
  }

  // Add event listener for update players button
  document.getElementById("add-players-btn").addEventListener("click", () => {
    if (updatePlayerNames()) {
      resetGame()
    }
  })

  document
    .getElementById("shuffle-btn")
    .addEventListener("click", shufflePlayers)

  const dragBtn = document.getElementById("drag-btn")
  if (dragBtn) {
    dragBtn.addEventListener("click", disablePlayerDragging)
  }

  const scoresDiv = document.getElementById("player-scores")
  if (scoresDiv) {
    const handleActivePlayerTrigger = (e) => {
      if (isDraggingPlayer) return
      if (!isBoardReady || lockBoard) return

      // Do not trigger if dragging handle was clicked
      if (e.target.closest(".drag-handle")) return

      const activeCard = e.target.closest(".player-card.current-player")
      if (!activeCard) return

      announceCurrentPlayerTurn(false)
    }

    scoresDiv.addEventListener("click", handleActivePlayerTrigger)
    scoresDiv.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const activeCard = document.activeElement?.closest(".player-card.current-player")
        if (activeCard && scoresDiv.contains(activeCard)) {
          e.preventDefault()
          handleActivePlayerTrigger(e)
        }
      }
    })
  }

  const rulesButton = document.getElementById("rules-button")
  if (rulesButton) {
    rulesButton.addEventListener("click", () => {
      keepTurnOnMatch = !keepTurnOnMatch
      rulesButton.classList.toggle("off", !keepTurnOnMatch)
      rulesButton.textContent = `Bonus Turns: ${keepTurnOnMatch ? "On" : "Off"}`
      localStorage.setItem("matchingGameKeepTurn", keepTurnOnMatch.toString())
    })
  }

  loadSavedPlayerNames()
  precacheNextKeepGoingAudio()

  // Initialize player sets dropdown
  populatePlayerSetSelect()

  // Saved Sets UI event listeners
  const playerSetSelect = document.getElementById("player-set-select")
  const deleteSetBtn = document.getElementById("delete-set-btn")
  const newSetNameInput = document.getElementById("new-set-name")
  const saveSetBtn = document.getElementById("save-set-btn")

  function initScheduleControlsMatchMaker() {
    const container = document.getElementById("new-set-days-container")
    const nameInput = document.getElementById("new-set-name")
    const startTimeInput = document.getElementById("new-set-start-time")
    const endTimeInput = document.getElementById("new-set-end-time")
    if (!container || !nameInput) return

    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    container.innerHTML = ""
    days.forEach((day) => {
      const label = document.createElement("label")
      label.style.cssText = "display: inline-flex; align-items: center; gap: 2px; font-size: 0.75rem; cursor: pointer;"
      const chk = document.createElement("input")
      chk.type = "checkbox"
      chk.value = day
      chk.className = "new-set-day-chk"
      label.appendChild(chk)
      label.appendChild(document.createTextNode(day))
      container.appendChild(label)
    })

    nameInput.addEventListener("input", () => {
      if (typeof window.SharedClassSync !== "undefined") {
        const sched = window.SharedClassSync.parseScheduleFromName(nameInput.value)
        if (sched) {
          if (startTimeInput) startTimeInput.value = sched.startTime
          if (endTimeInput) endTimeInput.value = sched.endTime
          container.querySelectorAll(".new-set-day-chk").forEach((chk) => {
            chk.checked = sched.days.includes(chk.value)
          })
        }
      }
    })
  }

  initScheduleControlsMatchMaker()

  if (playerSetSelect) {
    playerSetSelect.addEventListener("change", () => {
      loadPlayerSet(playerSetSelect.value, false)
    })
  }

  if (saveSetBtn && newSetNameInput) {
    saveSetBtn.addEventListener("click", () => {
      const setName = newSetNameInput.value.trim()
      const namesInput = document.getElementById("player-names-input").value.trim()

      if (!setName) {
        alert("Please enter a name for your list.")
        return
      }
      if (!namesInput) {
        alert("Please enter at least one player name before saving.")
        return
      }

      const names = namesInput
        .split(/[,\n]/)
        .map((name) => name.trim())
        .filter((name) => name.length > 0)

      if (names.length === 0) {
        alert("Please enter valid player names.")
        return
      }

      const sets = getPlayerSets()
      sets[setName] = names
      savePlayerSets(sets)

      currentLoadedClassName = setName

      // Save schedule & current units in SharedClassSync
      if (typeof window.SharedClassSync !== "undefined") {
        const startTimeInput = document.getElementById("new-set-start-time")
        const endTimeInput = document.getElementById("new-set-end-time")
        const dayChks = document.querySelectorAll(".new-set-day-chk:checked")
        const selectedDays = Array.from(dayChks).map((c) => c.value)

        const canonicals = activeUnits
          .map((u) => {
            const unitNum = u.unitName.match(/Unit (\d+)/)?.[1] || "1"
            return window.SharedClassSync.toCanonicalUnit(`${u.series}|${u.book}|${unitNum}`)?.id
          })
          .filter(Boolean)

        const sched = {
          days: selectedDays.length > 0 ? selectedDays : window.SharedClassSync.parseScheduleFromName(setName).days,
          startTime: startTimeInput?.value || "15:00",
          endTime: endTimeInput?.value || "16:00"
        }

        let profiles = {}
        try {
          profiles = JSON.parse(localStorage.getItem(window.SharedClassSync.SHARED_CLASS_PROFILES_KEY) || "{}")
        } catch {}

        const resolvedSeries = window.SharedClassSync.toSeriesSlug
          ? window.SharedClassSync.toSeriesSlug(activeSeriesKey)
          : (activeSeriesKey || "smart-phonics")

        profiles[setName] = {
          schedule: sched,
          units: canonicals.length > 0 ? canonicals : (profiles[setName]?.units || []),
          curriculumId: resolvedSeries,
          updatedAt: Date.now()
        }
        localStorage.setItem(window.SharedClassSync.SHARED_CLASS_PROFILES_KEY, JSON.stringify(profiles))
        window.SharedClassSync.syncUpstash(window.SharedClassSync.SHARED_CLASS_PROFILES_KEY, profiles)
      }

      newSetNameInput.value = ""
      populatePlayerSetSelect()
      playerSetSelect.value = setName
      if (deleteSetBtn) deleteSetBtn.style.display = "inline-block"
      
      const saveSetDetails = document.getElementById("save-set-details")
      if (saveSetDetails) {
        saveSetDetails.open = false
      }
      
      alert(`Saved list "${setName}" successfully!`)
    })
  }

  if (deleteSetBtn && playerSetSelect) {
    deleteSetBtn.addEventListener("click", () => {
      const selectedSetName = playerSetSelect.value
      if (!selectedSetName) return

      if (confirm(`Are you sure you want to delete the list "${selectedSetName}"?`)) {
        if (window.SharedClassSync?.deleteClass) {
          window.SharedClassSync.deleteClass(selectedSetName)
        } else {
          const sets = getPlayerSets()
          delete sets[selectedSetName]
          savePlayerSets(sets)
        }

        populatePlayerSetSelect()
        playerSetSelect.value = ""
        deleteSetBtn.style.display = "none"
      }
    })
  }

  // Cloud Sync (Convex Sync Code + Optional 4-Digit PIN) event listeners
  const connectSyncBtn = document.getElementById("connect-sync-btn")
  const createSyncBtn = document.getElementById("create-sync-btn")
  const disconnectSyncBtn = document.getElementById("disconnect-sync-btn")
  const syncStatus = document.getElementById("sync-status")
  const syncDetails = document.getElementById("sync-settings-details")
  const syncSummary = document.getElementById("sync-settings-summary")
  const syncCodeInput = document.getElementById("sync-code-input")
  const syncPinInput = document.getElementById("sync-pin-input")

  const refreshSyncSettingsUI = () => {
    const cfg = window.SharedClassSync?.getSyncConfig ? window.SharedClassSync.getSyncConfig() : { syncCode: "", pin: "" }
    if (syncCodeInput && cfg.syncCode) syncCodeInput.value = cfg.syncCode
    if (syncPinInput && cfg.pin) syncPinInput.value = cfg.pin
    if (disconnectSyncBtn) {
      disconnectSyncBtn.style.display = cfg.syncCode ? "block" : "none"
    }
    if (syncSummary) {
      syncSummary.textContent = cfg.syncCode ? "Cloud Sync (Connected)" : "Cloud Sync"
    }
  }

  if (syncCodeInput && (connectSyncBtn || createSyncBtn)) {
    refreshSyncSettingsUI()

    const handleSyncClick = async (mode) => {
      const code = syncCodeInput.value.trim()
      const pin = (syncPinInput?.value || "").trim()

      if (!code) {
        if (syncStatus) {
          syncStatus.textContent = "Please enter a Sync Code."
          syncStatus.className = "api-key-status error"
        }
        return
      }
      if (pin && !/^\d{4}$/.test(pin)) {
        if (syncStatus) {
          syncStatus.textContent = "PIN must be 4 digits (or left blank)."
          syncStatus.className = "api-key-status error"
        }
        return
      }

      if (syncStatus) {
        syncStatus.textContent = mode === "create" ? "Creating Sync Code..." : "Connecting & Syncing..."
        syncStatus.className = "api-key-status"
      }
      if (connectSyncBtn) connectSyncBtn.disabled = true
      if (createSyncBtn) createSyncBtn.disabled = true

      try {
        const res = mode === "create"
          ? await window.SharedClassSync.createSyncWorkspace(code, pin)
          : await window.SharedClassSync.connectSyncWorkspace(code, pin)

        if (res && res.ok) {
          refreshSyncSettingsUI()
          if (syncStatus) {
            syncStatus.textContent = `Connected as "${res.snapshot.syncCode}"!`
            syncStatus.className = "api-key-status success"
          }
          await syncWithUpstashOnLoad()
          setTimeout(() => {
            if (syncDetails) syncDetails.open = false
          }, 1500)
        } else {
          if (syncStatus) {
            syncStatus.textContent = res?.message || "Sync failed. Please check your Sync Code."
            syncStatus.className = "api-key-status error"
          }
          if (syncSummary) syncSummary.textContent = "Cloud Sync (Error)"
        }
      } catch (err) {
        console.error("Cloud Sync error:", err)
        if (syncStatus) {
          syncStatus.textContent = "Connection failed. Please try again."
          syncStatus.className = "api-key-status error"
        }
      } finally {
        if (connectSyncBtn) connectSyncBtn.disabled = false
        if (createSyncBtn) createSyncBtn.disabled = false
      }
    }

    connectSyncBtn?.addEventListener("click", () => handleSyncClick("connect"))
    createSyncBtn?.addEventListener("click", () => handleSyncClick("create"))
    disconnectSyncBtn?.addEventListener("click", () => {
      window.SharedClassSync?.clearSyncConfig?.()
      syncCodeInput.value = ""
      if (syncPinInput) syncPinInput.value = ""
      refreshSyncSettingsUI()
      if (syncStatus) {
        syncStatus.textContent = "Disconnected from Cloud Sync."
        syncStatus.className = "api-key-status"
      }
    })
  }

  // Silently refresh saved class list dropdown on background Convex updates without interrupting active game
  window.addEventListener("ae-cloud-sync-updated", () => {
    if (typeof populatePlayerSetSelect === "function") {
      populatePlayerSetSelect()
    }
  })
  loadSavedRulesPreference()

  // Initialize card library curriculum (Upstash -> CDN -> Local fallback)
  if (typeof initCardLibrary === "function") {
    try {
      await initCardLibrary()
    } catch (e) {
      console.warn("Error initializing card library:", e)
    }
  }

  // Populate unit selector and parse any explicit URL unit params
  createUnitSelector()

  // Pull updates from Upstash, match scheduled class, or load active session
  await syncWithUpstashOnLoad()

  // Re-sync when switching back to an open MatchMaker tab
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      syncWithUpstashOnLoad()
    }
  })

  // Render initial active units (from class profile, URL params, or empty state)
  loadActiveUnits()

  const resetUnitsBtn = document.getElementById("reset-units-btn")
  if (resetUnitsBtn) {
    resetUnitsBtn.addEventListener("click", () => {
      handleResetUnits()
    })
  }

  // ElevenLabs configuration initialization
  const apiKeyInput = document.getElementById("api-key-input")
  const saveApiKeyBtn = document.getElementById("save-api-key-btn")
  const apiKeyStatus = document.getElementById("api-key-status")
  const resetVoicesBtn = document.getElementById("reset-voices-btn")
  const voiceDetails = document.getElementById("voice-settings-details")
  const voiceSummary = document.getElementById("voice-settings-summary")

  if (apiKeyInput && saveApiKeyBtn && apiKeyStatus && resetVoicesBtn && voiceDetails && voiceSummary) {
    const savedKey = localStorage.getItem("elevenlabs_api_key")
    if (savedKey) {
      apiKeyInput.value = savedKey
      apiKeyStatus.textContent = "Verifying saved key..."
      apiKeyStatus.className = "api-key-status"
      
      verifyApiKey(savedKey).then((isValid) => {
        if (isValid) {
          apiKeyStatus.textContent = "API Key verified"
          apiKeyStatus.className = "api-key-status success"
          voiceSummary.textContent = "ElevenLabs Config (Connected)"
          precachePlayerTurnAudios()
          voiceDetails.open = false
        } else {
          apiKeyStatus.textContent = "Saved API Key is invalid"
          apiKeyStatus.className = "api-key-status error"
          voiceSummary.textContent = "ElevenLabs Config (Error)"
        }
      })
    }

    saveApiKeyBtn.addEventListener("click", async () => {
      const key = apiKeyInput.value.trim()
      if (!key) {
        localStorage.removeItem("elevenlabs_api_key")
        window.SharedClassSync?.setSharedApiKey?.("")
        apiKeyStatus.textContent = "API Key cleared."
        apiKeyStatus.className = "api-key-status success"
        voiceSummary.textContent = "ElevenLabs Config"
        return
      }

      apiKeyStatus.textContent = "Verifying key..."
      apiKeyStatus.className = "api-key-status"
      saveApiKeyBtn.disabled = true

      const isValid = await verifyApiKey(key)
      saveApiKeyBtn.disabled = false

      if (isValid) {
        localStorage.setItem("elevenlabs_api_key", key)
        window.SharedClassSync?.setSharedApiKey?.(key)
        apiKeyStatus.textContent = "API Key verified and saved!"
        apiKeyStatus.className = "api-key-status success"
        voiceSummary.textContent = "ElevenLabs Config (Connected)"
        precachePlayerTurnAudios()
        setTimeout(() => {
          voiceDetails.open = false
        }, 1000)
      } else {
        localStorage.removeItem("elevenlabs_api_key")
        window.SharedClassSync?.setSharedApiKey?.("")
        apiKeyStatus.textContent = "Verification failed. Invalid API Key."
        apiKeyStatus.className = "api-key-status error"
        voiceSummary.textContent = "ElevenLabs Config (Error)"
      }
    })

    resetVoicesBtn.addEventListener("click", () => {
      resetCachedVoices()
      const originalText = apiKeyStatus.textContent
      const originalClass = apiKeyStatus.className
      apiKeyStatus.textContent = "Voice cache reset!"
      apiKeyStatus.className = "api-key-status success"
      setTimeout(() => {
        apiKeyStatus.textContent = originalText
        apiKeyStatus.className = originalClass
      }, 2000)
    })

    const narratorToggle = document.getElementById("narrator-toggle")
    if (narratorToggle) {
      narratorToggle.checked = isNarratorEnabled
      narratorToggle.addEventListener("change", () => {
        isNarratorEnabled = narratorToggle.checked
        localStorage.setItem("elevenlabs_narrator_enabled", JSON.stringify(isNarratorEnabled))
        if (!isNarratorEnabled) {
          stopAllTurnVoices()
        }
      })
    }

    const wordVoiceModeSelect = document.getElementById("word-voice-mode-select")
    if (wordVoiceModeSelect) {
      wordVoiceModeSelect.value = localStorage.getItem("word_voice_mode") || "mixed"
      wordVoiceModeSelect.addEventListener("change", (e) => {
        localStorage.setItem("word_voice_mode", e.target.value)
      })
    }
  }

  // Add event listeners for grid resizing
  window.addEventListener("resize", adjustGridSizing)

  // Sidebar toggle event listeners
  const menuToggle = document.getElementById("menu-toggle")
  const sidebarClose = document.getElementById("sidebar-close")

  if (menuToggle && settingsSidebar && sidebarOverlay) {
    menuToggle.addEventListener("click", () => {
      settingsSidebar.classList.add("open")
      sidebarOverlay.classList.add("open")
    })
  }

  if (sidebarClose) {
    sidebarClose.addEventListener("click", closeSidebar)
  }
  if (sidebarOverlay) {
    sidebarOverlay.addEventListener("click", closeSidebar)
  }

  // Initial call to set sizing
  adjustGridSizing()
})

function adjustGridSizing() {
  const header = document.querySelector(".header")
  const gameBoard = document.getElementById("game-board")

  if (!gameBoard) return

  const headerHeight = header ? header.offsetHeight : 0
  const labelHeight = (activeUnitsLabel && activeUnitsLabel.textContent) ? activeUnitsLabel.offsetHeight : 0

  let verticalBuffer = 45
  if (labelHeight > 0) {
    verticalBuffer += 32
  }
  const totalUsedHeight = headerHeight + verticalBuffer + labelHeight
  const availableHeight = Math.max(200, window.innerHeight - totalUsedHeight)

  gameBoard.style.setProperty("--available-height", `${availableHeight}px`)

  const cards = gameBoard.querySelectorAll(".card-container")
  const totalCards = cards.length
  if (totalCards > 0) {
    const availableWidth = gameBoard.parentElement.clientWidth
    const computedStyle = window.getComputedStyle(gameBoard)
    const gap = parseFloat(computedStyle.gap) || 8

    let bestCols = 2
    let maxCardSize = 0

    let minCols = 2
    let maxCols = Math.min(totalCards, 12)
    if (availableWidth < 480) {
      maxCols = Math.min(totalCards, 3)
    } else if (availableWidth < 768) {
      maxCols = Math.min(totalCards, 7)
    }

    if (totalCards > 4) {
      maxCols = Math.min(maxCols, Math.ceil(totalCards / 2))
    }

    minCols = Math.min(minCols, maxCols)

    for (let c = minCols; c <= maxCols; c++) {
      const r = Math.ceil(totalCards / c)
      const sizeW = (availableWidth - gap * (c - 1)) / c
      const sizeH = (availableHeight - gap * (r - 1)) / r
      const size = Math.min(sizeW, sizeH)

      if (size > maxCardSize) {
        maxCardSize = size
        bestCols = c
      }
    }

    // Prefer a "clean" layout where every row is full, as long as the
    // cards are at least 90% as large as the absolute maximum.
    let cleanBestCols = bestCols
    let cleanBestSize = 0
    for (let c = minCols; c <= maxCols; c++) {
      if (totalCards % c !== 0) continue
      const r = totalCards / c
      const sizeW = (availableWidth - gap * (c - 1)) / c
      const sizeH = (availableHeight - gap * (r - 1)) / r
      const size = Math.min(sizeW, sizeH)
      if (size > cleanBestSize) {
        cleanBestSize = size
        cleanBestCols = c
      }
    }
    if (cleanBestSize > 0 && cleanBestSize >= maxCardSize * 0.90) {
      bestCols = cleanBestCols
      maxCardSize = cleanBestSize
    }

    gameBoard.style.setProperty("--card-size", `${maxCardSize}px`)
    // Lock the board width so flexbox wraps at exactly bestCols per row.
    // Without this, flex would let the browser fit more cards if the
    // container is wide enough, breaking the column count the JS computed.
    const boardWidth = bestCols * maxCardSize + (bestCols - 1) * gap
    gameBoard.style.maxWidth = `${boardWidth}px`

    adjustCardWordFontSize(maxCardSize)
  }
}

function adjustCardWordFontSize(cardSize) {
  const gameBoard = document.getElementById("game-board")
  if (!gameBoard) return

  const cards = Array.from(gameBoard.querySelectorAll(".card .word"))
  if (cards.length === 0) return

  // Set safety bounds based on cardSize
  // - maxWidth leaves 24px (12px on left & right) to keep text away from borders
  // - maxHeight leaves 72px (36px top & bottom clearance when centered) to avoid player tag overlap at the bottom
  const maxWidth = Math.max(10, cardSize - 24)
  const maxHeight = Math.max(10, cardSize - 72)

  let minFontSize = 10
  let maxFontSize = maxHeight
  if (maxFontSize < minFontSize) maxFontSize = minFontSize

  let optimalSize = minFontSize

  const canvas = document.createElement("canvas")
  const context = canvas.getContext("2d")

  while (minFontSize <= maxFontSize) {
    const midSize = Math.floor((minFontSize + maxFontSize) / 2)
    context.font = `600 ${midSize}px "Outfit", sans-serif`

    let allFit = true
    for (const card of cards) {
      const text = card.textContent.trim()
      const metrics = context.measureText(text)
      
      if (metrics.width > maxWidth || midSize > maxHeight) {
        allFit = false
        break
      }
    }

    if (allFit) {
      optimalSize = midSize
      minFontSize = midSize + 1
    } else {
      maxFontSize = midSize - 1
    }
  }

  gameBoard.style.setProperty("--dynamic-word-size", `${optimalSize}px`)
}

// Expose debug variables to window
Object.defineProperty(window, "players", { get: () => players })
Object.defineProperty(window, "currentPlayerIndex", { get: () => currentPlayerIndex })
Object.defineProperty(window, "isDraggingEnabled", { get: () => isDraggingEnabled })
Object.defineProperty(window, "words", { get: () => words })
Object.defineProperty(window, "images", { get: () => images })
Object.defineProperty(window, "firstSelected", { get: () => firstSelected })
Object.defineProperty(window, "lockBoard", { get: () => lockBoard })
Object.defineProperty(window, "isBoardReady", { get: () => isBoardReady })
Object.defineProperty(window, "matchedPairs", { get: () => matchedPairs })
Object.defineProperty(window, "numPairs", { get: () => numPairs })
Object.defineProperty(window, "tries", { get: () => tries })
Object.defineProperty(window, "keepTurnOnMatch", { get: () => keepTurnOnMatch })
Object.defineProperty(window, "activeUnits", { get: () => activeUnits })
Object.defineProperty(window, "combinedUnitItems", { get: () => combinedUnitItems })

window.resetGame = resetGame
window.updatePlayerScores = updatePlayerScores
window.updatePlayerNames = updatePlayerNames
window.enablePlayerDragging = enablePlayerDragging
window.disablePlayerDragging = disablePlayerDragging
window.shufflePlayers = shufflePlayers
window.loadActiveUnits = loadActiveUnits
window.applyUnitsToMatchMaker = applyUnitsToMatchMaker
window.renderWordSelectionUI = renderWordSelectionUI
window.toggleUnit = toggleUnit
window.handleSeriesChange = handleSeriesChange
window.handleResetUnits = handleResetUnits
window.toggleLevelAll = toggleLevelAll
window.createCards = createCards
window.adjustGridSizing = adjustGridSizing
window.adjustCardWordFontSize = adjustCardWordFontSize
window.announceCurrentPlayerTurn = announceCurrentPlayerTurn
window.loadPlayerSet = loadPlayerSet
window.syncWithUpstashOnLoad = syncWithUpstashOnLoad
window.highlightTargetSounds = highlightTargetSounds

