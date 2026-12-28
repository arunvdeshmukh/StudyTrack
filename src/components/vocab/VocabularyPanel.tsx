import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit2,
  FolderOpen,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { BatchDeletionPreview, calculateVocabStats } from '../../lib/srs';
import { triggerHaptic } from '../../lib/sound';
import { VocabDifficulty, VocabDuplicateMode, VocabReviewOutcome, VocabWord } from '../../types';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

type VocabFilter = 'all' | 'due' | 'revision' | 'learned';

const DUPLICATE_MODES: { id: VocabDuplicateMode; label: string; desc: string }[] = [
  { id: 'merge', label: 'Merge & Keep Progress', desc: 'Keep existing definitions & SRS schedule; link to new batch.' },
  { id: 'overwrite', label: 'Overwrite Definitions', desc: 'Update meanings & examples while keeping review schedule & ID.' },
  { id: 'skip', label: 'Skip Duplicates', desc: 'Ignore matching words and import only genuinely new entries.' },
];

export const VocabularyPanel: React.FC = () => {
  const {
    todayKey,
    vocabWords,
    vocabReviews,
    vocabBatches,
    vocabBatchWords,
    lastVocabUndo,
    addVocabWord,
    updateVocabWord,
    deleteVocabWord,
    executeVocabBatchImport,
    previewDeleteVocabBatch,
    deleteVocabBatchSafely,
    undoLastVocabImport,
    reviewVocabWord,
    showToast,
  } = useStudy();

  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VocabFilter>('all');
  const [activeBatchFilter, setActiveBatchFilter] = useState<string | null>(null);
  const [showBatches, setShowBatches] = useState(false);

  // Add / Edit word modal
  const [wordModalOpen, setWordModalOpen] = useState(false);
  const [editing, setEditing] = useState<VocabWord | null>(null);
  const [wordInput, setWordInput] = useState('');
  const [meaningInput, setMeaningInput] = useState('');
  const [pronInput, setPronInput] = useState('');
  const [synInput, setSynInput] = useState('');
  const [antInput, setAntInput] = useState('');
  const [exampleInput, setExampleInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('');
  const [diffInput, setDiffInput] = useState<VocabDifficulty>('medium');
  const [formError, setFormError] = useState('');

  // Batch Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('pasted-vocabulary.csv');
  const [importDuplicateMode, setImportDuplicateMode] = useState<VocabDuplicateMode>('merge');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [lastImportSummary, setLastImportSummary] = useState<string | null>(null);

  // Safe batch delete preview modal
  const [deletePreview, setDeletePreview] = useState<{
    batchName: string;
    preview: BatchDeletionPreview;
  } | null>(null);

  // 3D Flashcard Deck state
  const [deck, setDeck] = useState<VocabWord[] | null>(null);
  const [deckIdx, setDeckIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [deckAnim, setDeckAnim] = useState<'animate-deck-next' | 'animate-deck-prev' | ''>('');
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef<number | null>(null);
  const dragStartY = useRef<number | null>(null);
  const didSwipeMove = useRef(false);

  const stats = useMemo(
    () => calculateVocabStats(vocabWords, vocabReviews, todayKey),
    [vocabWords, vocabReviews, todayKey]
  );

  // Membership lookup map: wordId -> batchId[]
  const batchesByWord = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of vocabBatchWords) {
      const list = map.get(link.wordId) || [];
      list.push(link.batchId);
      map.set(link.wordId, list);
    }
    return map;
  }, [vocabBatchWords]);

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vocabWords.filter((w) => {
      if (activeBatchFilter) {
        const wBatches = batchesByWord.get(w.id) || [];
        if (!wBatches.includes(activeBatchFilter)) return false;
      }
      if (filter === 'due' && w.dueDate > todayKey) return false;
      if (filter === 'revision' && w.status !== 'revision') return false;
      if (filter === 'learned' && w.status !== 'learned') return false;
      if (!q) return true;
      return (
        w.word.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q) ||
        w.category?.toLowerCase().includes(q) ||
        w.synonyms.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [vocabWords, search, filter, todayKey, activeBatchFilter, batchesByWord]);

  const openAddWord = () => {
    setEditing(null);
    setWordInput('');
    setMeaningInput('');
    setPronInput('');
    setSynInput('');
    setAntInput('');
    setExampleInput('');
    setCategoryInput('');
    setDiffInput('medium');
    setFormError('');
    setWordModalOpen(true);
  };

  const openEditWord = (w: VocabWord) => {
    setEditing(w);
    setWordInput(w.word);
    setMeaningInput(w.meaning);
    setPronInput(w.pronunciation || '');
    setSynInput(w.synonyms.join(', '));
    setAntInput(w.antonyms.join(', '));
    setExampleInput(w.example);
    setCategoryInput(w.category || '');
    setDiffInput(w.difficulty);
    setFormError('');
    setWordModalOpen(true);
  };

  const handleSaveWord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const synonyms = synInput.split(',').map((s) => s.trim()).filter(Boolean);
    const antonyms = antInput.split(',').map((s) => s.trim()).filter(Boolean);

    if (editing) {
      if (!wordInput.trim() || !meaningInput.trim()) {
        setFormError('Word and meaning are required.');
        return;
      }
      await updateVocabWord({
        ...editing,
        word: wordInput.trim(),
        meaning: meaningInput.trim(),
        pronunciation: pronInput.trim(),
        synonyms,
        antonyms,
        example: exampleInput.trim(),
        category: categoryInput.trim(),
        difficulty: diffInput,
      });
      setWordModalOpen(false);
      return;
    }

    const res = await addVocabWord({
      word: wordInput,
      meaning: meaningInput,
      pronunciation: pronInput,
      synonyms,
      antonyms,
      example: exampleInput,
      category: categoryInput,
      difficulty: diffInput,
    });
    if (!res.ok) {
      setFormError(res.error || 'Could not save word.');
      return;
    }
    setWordModalOpen(false);
  };

  const handleRunImport = async (raw: string, fileName: string) => {
    setImportError('');
    const res = await executeVocabBatchImport({
      rawText: raw,
      sourceFileName: fileName,
      duplicateMode: importDuplicateMode,
    });
    if (!res.valid) {
      setImportError(res.error || 'Import failed.');
      return;
    }
    setLastImportSummary(
      `Added ${res.addedCount} · Updated ${res.updatedCount} · Skipped ${res.skippedCount}`
    );
    setImportText('');
    setImportOpen(false);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFileName(file.name);
    const text = await file.text();
    setImportText(text);
    setImportError('');
  };

  const startDeck = (mode: 'due' | 'random') => {
    const source =
      mode === 'due'
        ? filteredWords.filter((w) => w.dueDate <= todayKey)
        : [...filteredWords].sort(() => Math.random() - 0.5);
    if (source.length === 0) {
      showToast(mode === 'due' ? 'No words due today.' : 'Add words first to review.');
      return;
    }
    setDeck(source);
    setDeckIdx(0);
    setFlipped(false);
    setDragX(0);
    setDeckAnim('animate-deck-next');
    triggerHaptic('light');
  };

  const goCard = (dir: 'next' | 'prev') => {
    if (!deck) return;
    const nextIdx = dir === 'next' ? deckIdx + 1 : deckIdx - 1;
    if (nextIdx < 0 || nextIdx >= deck.length) return;
    setFlipped(false);
    setDragX(0);
    setDeckAnim(dir === 'next' ? 'animate-deck-next' : 'animate-deck-prev');
    setDeckIdx(nextIdx);
    triggerHaptic('selection');
  };

  const handleOutcome = async (outcome: VocabReviewOutcome) => {
    if (!deck || !deck[deckIdx]) return;
    const word = deck[deckIdx];
    await reviewVocabWord(word.id, outcome);
    setFlipped(false);
    setDragX(0);
    if (deckIdx < deck.length - 1) {
      setDeckAnim('animate-deck-next');
      setDeckIdx((i) => i + 1);
    } else {
      setDeck(null);
      showToast('Review session complete.');
    }
  };

  const activeCard = deck ? deck[deckIdx] : null;
  const activeBatchName = activeBatchFilter
    ? vocabBatches.find((b) => b.id === activeBatchFilter)?.sourceFileName
    : null;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Quiet Stats Strip */}
      <div className="grid grid-cols-4 divide-x divide-border-subtle py-2.5 border-y border-border-subtle text-center">
        <div>
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Total</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.total}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Due</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.dueToday}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Revise</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.needRevision}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Learned</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.learned}</p>
        </div>
      </div>

      {/* Review Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => startDeck('due')}
          className="py-3 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable inline-flex items-center justify-center gap-1.5"
        >
          <BookOpen className="w-3.5 h-3.5" />
          Review Due ({stats.dueToday})
        </button>
        <button
          type="button"
          onClick={() => startDeck('random')}
          className="py-3 rounded-xl border border-border-strong bg-bg-card text-text-primary text-xs font-medium pressable inline-flex items-center justify-center gap-1.5"
        >
          <Shuffle className="w-3.5 h-3.5" />
          Random Deck
        </button>
      </div>

      {/* Last import summary + Undo Last Import */}
      {(lastImportSummary || lastVocabUndo) && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-bg-card border border-border-subtle text-[11px]">
          <span className="text-text-secondary truncate tabular-nums">
            {lastImportSummary || `Last import: ${lastVocabUndo?.sourceFileName}`}
          </span>
          {lastVocabUndo && (
            <button
              type="button"
              onClick={async () => {
                await undoLastVocabImport();
                setLastImportSummary(null);
              }}
              className="inline-flex items-center gap-1 text-text-primary font-medium shrink-0 pressable"
            >
              <RotateCcw className="w-3 h-3" />
              Undo
            </button>
          )}
        </div>
      )}

      {/* Toolbar: Search + Import + Add */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search words..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-text-primary"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setImportError('');
            setImportFileName('pasted-vocabulary.csv');
            setImportOpen(true);
          }}
          className="px-2.5 py-2 rounded-xl border border-border-subtle bg-bg-card text-text-secondary hover:text-text-primary pressable inline-flex items-center gap-1 text-xs"
          aria-label="Bulk import vocabulary"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Import</span>
        </button>
        <button
          type="button"
          onClick={openAddWord}
          className="px-3 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-bg-card border border-border-subtle">
        {(['all', 'due', 'revision', 'learned'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`py-1.5 rounded-lg text-[11px] font-medium capitalize transition-colors ${
              filter === f ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Active Batch Filter Indicator */}
      {activeBatchName && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-bg-elevated text-[11px] text-text-secondary">
          <span className="truncate">Batch: {activeBatchName}</span>
          <button
            type="button"
            onClick={() => setActiveBatchFilter(null)}
            className="text-text-primary font-medium ml-2 shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* Import Batches Manager (progressive disclosure) */}
      {vocabBatches.length > 0 && (
        <section className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
          <button
            type="button"
            onClick={() => setShowBatches((v) => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <FolderOpen className="w-3.5 h-3.5 text-text-secondary" />
              <span className="text-xs font-semibold text-text-primary">
                Imported Batches ({vocabBatches.length})
              </span>
            </div>
            {showBatches ? (
              <ChevronUp className="w-4 h-4 text-text-muted" />
            ) : (
              <ChevronDown className="w-4 h-4 text-text-muted" />
            )}
          </button>

          {showBatches && (
            <div className="mt-3 pt-2.5 border-t border-border-subtle divide-y divide-border-subtle animate-fade-in">
              {vocabBatches.map((batch) => (
                <div key={batch.id} className="py-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveBatchFilter((prev) => (prev === batch.id ? null : batch.id))
                    }
                    className="min-w-0 text-left flex-1"
                  >
                    <p className="text-xs font-medium text-text-primary truncate">
                      {batch.sourceFileName}
                    </p>
                    <p className="text-[10px] text-text-muted tabular-nums mt-0.5">
                      {batch.wordCount} words · {new Date(batch.importedAt).toLocaleDateString()} · {batch.duplicateMode}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeletePreview({
                        batchName: batch.sourceFileName,
                        preview: previewDeleteVocabBatch(batch.id),
                      })
                    }
                    className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated shrink-0"
                    aria-label={`Delete batch ${batch.sourceFileName}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Word List (Quiet Craft — dividers over nested boxes) */}
      {filteredWords.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={vocabWords.length === 0 ? 'No vocabulary words yet' : 'No matching words'}
          description={
            vocabWords.length === 0
              ? 'Add words manually or import a CSV / JSON file to begin spaced-repetition flashcards.'
              : 'Try another filter or search query.'
          }
          action={
            vocabWords.length === 0 ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={openAddWord}
                  className="px-4 py-2 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold"
                >
                  Add Word
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="px-4 py-2 rounded-xl border border-border-strong text-xs font-medium text-text-primary"
                >
                  Import CSV/JSON
                </button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-border-subtle border-y border-border-subtle">
          {filteredWords.map((w) => {
            const membershipCount = (batchesByWord.get(w.id) || []).length;
            return (
              <div key={w.id} className="py-3 px-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-text-primary">{w.word}</span>
                      {w.pronunciation && (
                        <span className="text-[11px] text-text-muted italic">{w.pronunciation}</span>
                      )}
                      <span className="text-[9px] uppercase tracking-wider text-text-muted">
                        {w.status}
                        {w.isManual ? ' · manual' : ''}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary mt-0.5 leading-snug">{w.meaning}</p>
                    <p className="text-[10px] text-text-muted mt-1 tabular-nums">
                      {w.dueDate <= todayKey ? 'Due today' : `Due ${w.dueDate}`}
                      {w.category ? ` · ${w.category}` : ''}
                      {membershipCount > 1 ? ` · ${membershipCount} batches` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditWord(w)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                      aria-label="Edit word"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteVocabWord(w.id)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-elevated"
                      aria-label="Delete word"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* --- REDESIGNED 3D FLASHCARD DECK MODAL --- */}
      <Modal
        open={Boolean(activeCard)}
        onClose={() => setDeck(null)}
        title={activeCard ? `${deckIdx + 1} / ${deck?.length}` : ''}
        subtitle="Tap to flip · Swipe to navigate"
        footer={
          flipped && activeCard ? (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleOutcome('again')}
                className="py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary pressable"
              >
                Again
              </button>
              <button
                type="button"
                onClick={() => handleOutcome('need_revision')}
                className="py-2.5 rounded-xl border border-border-strong bg-bg-elevated text-xs font-semibold text-text-primary pressable"
              >
                Revise
              </button>
              <button
                type="button"
                onClick={() => handleOutcome('known')}
                className="py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
              >
                Known
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setFlipped(true);
              }}
              className="w-full py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              Reveal Meaning
            </button>
          )
        }
      >
        {activeCard && deck && (
          <div className="space-y-4" data-no-tab-swipe="true">
            {/* Subtle progress line */}
            <div className="h-1 w-full rounded-full bg-bg-elevated overflow-hidden">
              <div
                className="h-full bg-text-primary transition-all duration-200"
                style={{ width: `${Math.round(((deckIdx + 1) / deck.length) * 100)}%` }}
              />
            </div>

            {/* Apple Wallet-inspired stacked card stage */}
            <div className="relative pt-2 pb-1">
              {deckIdx < deck.length - 1 && (
                <div
                  className="absolute inset-x-4 top-0 h-full rounded-[1.25rem] bg-[#1D1D20] border border-white/[0.06] pointer-events-none"
                  style={{ transform: 'scale(0.955) translateY(-4px)' }}
                  aria-hidden="true"
                />
              )}

              <div
                key={activeCard.id}
                className={`relative flashcard-scene ${deckAnim}`}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (!t) return;
                  dragStartX.current = t.clientX;
                  dragStartY.current = t.clientY;
                  didSwipeMove.current = false;
                  setIsDragging(true);
                }}
                onTouchMove={(e) => {
                  if (dragStartX.current === null || dragStartY.current === null) return;
                  const t = e.touches[0];
                  if (!t) return;
                  const dx = t.clientX - dragStartX.current;
                  const dy = t.clientY - dragStartY.current;
                  if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                    e.stopPropagation();
                    didSwipeMove.current = true;
                    setDragX(Math.max(-140, Math.min(140, dx)));
                  }
                }}
                onTouchEnd={() => {
                  setIsDragging(false);
                  if (didSwipeMove.current) {
                    if (dragX < -65) goCard('next');
                    else if (dragX > 65) goCard('prev');
                  }
                  setDragX(0);
                  dragStartX.current = null;
                  dragStartY.current = null;
                }}
                style={{
                  transform:
                    dragX !== 0 ? `translateX(${dragX}px) rotate(${dragX * 0.04}deg)` : undefined,
                  transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (didSwipeMove.current) {
                      didSwipeMove.current = false;
                      return;
                    }
                    triggerHaptic('selection');
                    setFlipped((f) => !f);
                  }}
                  onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setFlipped((f) => !f)}
                  className={`flashcard-inner cursor-pointer select-none ${flipped ? 'is-flipped' : ''}`}
                  aria-label={flipped ? 'Flashcard back — tap to show word' : 'Flashcard front — tap to flip'}
                >
                  {/* FRONT FACE */}
                  <div className="flashcard-face bg-bg-card border border-border-strong p-6 justify-center items-center text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                    <span className="text-[10px] uppercase tracking-[0.2em] text-text-muted mb-5">
                      {activeCard.category || 'Vocabulary'}
                    </span>
                    <h3 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-primary leading-tight break-words max-w-full">
                      {activeCard.word}
                    </h3>
                    {activeCard.pronunciation && (
                      <p className="text-xs text-text-muted italic mt-2.5">
                        {activeCard.pronunciation}
                      </p>
                    )}
                    <p className="text-[11px] text-text-muted mt-8">Front · Tap to flip</p>
                  </div>

                  {/* BACK FACE (180deg rotated cleanly — zero mirrored text) */}
                  <div className="flashcard-face flashcard-back bg-bg-elevated border border-border-strong p-5 justify-start text-left overflow-y-auto shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                    <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-border-subtle">
                      <span className="text-sm font-semibold text-text-primary truncate">
                        {activeCard.word}
                      </span>
                      <span className="text-[9px] uppercase tracking-widest text-text-muted shrink-0">
                        Back
                      </span>
                    </div>

                    <p className="text-[15px] text-text-primary leading-relaxed mt-3">
                      {activeCard.meaning}
                    </p>

                    {activeCard.synonyms.length > 0 && (
                      <p className="text-xs text-text-secondary leading-relaxed mt-3">
                        <span className="text-text-muted uppercase tracking-wider text-[10px] mr-1.5">
                          Synonyms
                        </span>
                        {activeCard.synonyms.join(', ')}
                      </p>
                    )}
                    {activeCard.antonyms.length > 0 && (
                      <p className="text-xs text-text-secondary leading-relaxed mt-2">
                        <span className="text-text-muted uppercase tracking-wider text-[10px] mr-1.5">
                          Antonyms
                        </span>
                        {activeCard.antonyms.join(', ')}
                      </p>
                    )}
                    {activeCard.example && (
                      <p className="text-xs text-text-secondary italic border-l-2 border-white/25 pl-3 mt-3.5 leading-relaxed">
                        &ldquo;{activeCard.example}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-text-muted pt-1">
              <button
                type="button"
                disabled={deckIdx === 0}
                onClick={() => goCard('prev')}
                className="inline-flex items-center gap-1 disabled:opacity-30 pressable"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="tabular-nums text-[11px]">Recall streak: {stats.recallStreak}</span>
              <button
                type="button"
                disabled={deckIdx >= deck.length - 1}
                onClick={() => goCard('next')}
                className="inline-flex items-center gap-1 disabled:opacity-30 pressable"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Word Modal */}
      <Modal
        open={wordModalOpen}
        onClose={() => setWordModalOpen(false)}
        title={editing ? 'Edit Word' : 'Add Vocabulary Word'}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setWordModalOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="vocab-word-form"
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              {editing ? 'Save Changes' : 'Add Word'}
            </button>
          </div>
        }
      >
        <form id="vocab-word-form" onSubmit={handleSaveWord} className="space-y-3">
          {formError && (
            <div className="px-3 py-2 rounded-lg border border-rose-400/30 bg-bg-elevated text-xs text-rose-200">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-xs text-text-secondary">Word *</span>
              <input
                type="text"
                required
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-sm text-text-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs text-text-secondary">Pronunciation</span>
              <input
                type="text"
                value={pronInput}
                onChange={(e) => setPronInput(e.target.value)}
                placeholder="/lɪˈkɒn.ɪk/"
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs text-text-secondary">Meaning *</span>
            <textarea
              rows={2}
              required
              value={meaningInput}
              onChange={(e) => setMeaningInput(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary resize-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-xs text-text-secondary">Synonyms (comma-sep)</span>
              <input
                type="text"
                value={synInput}
                onChange={(e) => setSynInput(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs text-text-secondary">Antonyms (comma-sep)</span>
              <input
                type="text"
                value={antInput}
                onChange={(e) => setAntInput(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs text-text-secondary">Example Sentence</span>
            <textarea
              rows={2}
              value={exampleInput}
              onChange={(e) => setExampleInput(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary resize-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-xs text-text-secondary">Category / Root</span>
              <input
                type="text"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                placeholder="e.g., Tone, Root"
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs text-text-secondary">Difficulty</span>
              <select
                value={diffInput}
                onChange={(e) => setDiffInput(e.target.value as VocabDifficulty)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          </div>
        </form>
      </Modal>

      {/* Bulk Batch Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Vocabulary Batch"
        subtitle="Track sources, handle duplicates safely, and undo anytime."
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-4 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-primary"
            >
              Choose File
            </button>
            <button
              type="button"
              onClick={() => handleRunImport(importText, importFileName)}
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              Import Batch
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          {importError && (
            <div className="px-3 py-2 rounded-lg border border-rose-400/30 bg-bg-elevated text-xs text-rose-200">
              {importError}
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleFileImport}
            className="hidden"
          />

          <label className="block">
            <span className="text-xs text-text-secondary">Batch / Source Name</span>
            <input
              type="text"
              value={importFileName}
              onChange={(e) => setImportFileName(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-bg-primary border border-border-subtle text-xs text-text-primary"
            />
          </label>

          <div className="space-y-1.5">
            <span className="text-xs text-text-secondary block">When Duplicate Words Match</span>
            {DUPLICATE_MODES.map((m) => {
              const active = importDuplicateMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setImportDuplicateMode(m.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-colors ${
                    active
                      ? 'bg-bg-elevated border-white/40 text-text-primary'
                      : 'bg-bg-primary border-border-subtle text-text-secondary'
                  }`}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[10px] text-text-muted mt-0.5">{m.desc}</p>
                </button>
              );
            })}
          </div>

          <textarea
            rows={5}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={`word,meaning,pronunciation,synonyms,antonyms,example,category,difficulty\nLaconic,Using very few words,,concise;terse,verbose,His laconic reply ended the debate.,Style,medium`}
            className="w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-xs font-mono text-text-primary placeholder:text-text-muted resize-none"
          />
          <p className="text-[10px] text-text-muted leading-relaxed">
            Matching ignores capitalization and extra spaces. Existing review history and SM-2 schedules are never reset.
          </p>
        </div>
      </Modal>

      {/* Safe Batch Deletion Preview Modal */}
      <Modal
        open={Boolean(deletePreview)}
        onClose={() => setDeletePreview(null)}
        title="Delete Import Batch?"
        subtitle={deletePreview?.batchName}
        maxWidthClass="max-w-sm"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDeletePreview(null)}
              className="flex-1 py-2.5 rounded-xl border border-border-strong bg-bg-card text-xs font-medium text-text-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deletePreview) return;
                const bid = deletePreview.preview.batchId;
                setDeletePreview(null);
                await deleteVocabBatchSafely(bid);
                if (activeBatchFilter === bid) setActiveBatchFilter(null);
              }}
              className="flex-1 py-2.5 rounded-xl bg-rose-500/85 text-white text-xs font-semibold pressable"
            >
              Remove Batch
            </button>
          </div>
        }
      >
        {deletePreview && (
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1.5 border-b border-border-subtle tabular-nums">
              <span className="text-text-secondary">Words in this batch</span>
              <span className="font-semibold text-text-primary">{deletePreview.preview.totalInBatch}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border-subtle tabular-nums">
              <span className="text-text-secondary">Shared with other batches (kept)</span>
              <span className="text-text-primary">{deletePreview.preview.sharedWithOtherBatches}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border-subtle tabular-nums">
              <span className="text-text-secondary">Manual words (kept)</span>
              <span className="text-text-primary">{deletePreview.preview.manualProtected}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border-subtle tabular-nums">
              <span className="text-text-secondary">Reviewed / mastered (kept)</span>
              <span className="text-text-primary">{deletePreview.preview.reviewedProtected}</span>
            </div>
            <div className="flex justify-between py-1.5 tabular-nums">
              <span className="text-text-secondary">Unreviewed exclusive (removed)</span>
              <span className="font-semibold text-amber-300/90">
                {deletePreview.preview.safeToDeleteIds.length}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
