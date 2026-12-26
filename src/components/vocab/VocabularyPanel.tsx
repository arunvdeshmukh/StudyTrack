import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { calculateVocabStats, parseVocabImport } from '../../lib/srs';
import { triggerHaptic } from '../../lib/sound';
import { VocabDifficulty, VocabReviewOutcome, VocabWord } from '../../types';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

type VocabFilter = 'all' | 'due' | 'revision' | 'learned';

export const VocabularyPanel: React.FC = () => {
  const {
    todayKey,
    vocabWords,
    vocabReviews,
    addVocabWord,
    updateVocabWord,
    deleteVocabWord,
    importVocabWords,
    reviewVocabWord,
    showToast,
  } = useStudy();

  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VocabFilter>('all');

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

  // Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');

  // Flashcard session modal
  const [deck, setDeck] = useState<VocabWord[] | null>(null);
  const [deckIdx, setDeckIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const swipeStartX = useRef<number | null>(null);

  const stats = useMemo(
    () => calculateVocabStats(vocabWords, vocabReviews, todayKey),
    [vocabWords, vocabReviews, todayKey]
  );

  const filteredWords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vocabWords.filter((w) => {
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
  }, [vocabWords, search, filter, todayKey]);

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

  const handleRunImport = async (raw: string) => {
    setImportError('');
    const res = parseVocabImport(raw, vocabWords, todayKey);
    if (!res.valid) {
      setImportError(res.error || 'Import failed.');
      return;
    }
    if (res.words.length === 0) {
      setImportError(`All ${res.skipped} entries were duplicates or incomplete.`);
      return;
    }
    await importVocabWords(res.words);
    if (res.skipped > 0) {
      showToast(`Imported ${res.words.length} (${res.skipped} skipped)`);
    }
    setImportText('');
    setImportOpen(false);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    await handleRunImport(text);
  };

  const startDeck = (mode: 'due' | 'random') => {
    const source =
      mode === 'due'
        ? vocabWords.filter((w) => w.dueDate <= todayKey)
        : [...vocabWords].sort(() => Math.random() - 0.5);
    if (source.length === 0) {
      showToast(mode === 'due' ? 'No words due today!' : 'Add words first to review.');
      return;
    }
    setDeck(source);
    setDeckIdx(0);
    setFlipped(false);
    triggerHaptic('light');
  };

  const handleOutcome = async (outcome: VocabReviewOutcome) => {
    if (!deck || !deck[deckIdx]) return;
    const word = deck[deckIdx];
    await reviewVocabWord(word.id, outcome);
    setFlipped(false);
    if (deckIdx < deck.length - 1) {
      setDeckIdx((i) => i + 1);
    } else {
      setDeck(null);
      showToast('Review session complete!');
    }
  };

  const activeCard = deck ? deck[deckIdx] : null;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Compact Stats Strip */}
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="p-2.5 rounded-xl bg-bg-card border border-border-subtle">
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Total</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.total}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-bg-card border border-border-subtle">
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Due</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.dueToday}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-bg-card border border-border-subtle">
          <p className="text-[9px] uppercase tracking-wider text-text-muted">Revise</p>
          <p className="text-base font-bold tabular-nums text-text-primary mt-0.5">{stats.needRevision}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-bg-card border border-border-subtle">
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
          Random Review
        </button>
      </div>

      {/* Toolbar: Search + Add + Import */}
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
            setImportOpen(true);
          }}
          className="p-2 rounded-xl border border-border-subtle bg-bg-card text-text-secondary hover:text-text-primary pressable"
          aria-label="Bulk import vocabulary"
        >
          <Upload className="w-4 h-4" />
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
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-bg-card border border-border-subtle">
        {(['all', 'due', 'revision', 'learned'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`py-1.5 rounded-lg text-[11px] font-medium capitalize ${
              filter === f ? 'bg-text-primary text-bg-primary' : 'text-text-secondary'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Word List */}
      {filteredWords.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={vocabWords.length === 0 ? 'No vocabulary words yet' : 'No matching words'}
          description={
            vocabWords.length === 0
              ? 'Add words manually or bulk-import your CSV / JSON vocabulary list to start spaced repetition.'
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
        <div className="space-y-2.5">
          {filteredWords.map((w) => (
            <div key={w.id} className="p-3.5 rounded-2xl bg-bg-card border border-border-subtle">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-text-primary">{w.word}</span>
                    {w.pronunciation && (
                      <span className="text-[11px] text-text-muted italic">{w.pronunciation}</span>
                    )}
                    <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-border-subtle text-text-muted">
                      {w.status}
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary mt-1">{w.meaning}</p>
                  <p className="text-[10px] text-text-muted mt-1 tabular-nums">
                    Next review: {w.dueDate <= todayKey ? 'Due today' : w.dueDate}
                    {w.category ? ` · ${w.category}` : ''}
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
          ))}
        </div>
      )}

      {/* Flashcard Review Modal */}
      <Modal
        open={Boolean(activeCard)}
        onClose={() => setDeck(null)}
        title={activeCard ? `Card ${deckIdx + 1} of ${deck?.length}` : ''}
        subtitle="Tap card to flip · Swipe left/right to navigate"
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
              onClick={() => setFlipped(true)}
              className="w-full py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              Show Meaning
            </button>
          )
        }
      >
        {activeCard && (
          <div className="space-y-4">
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                triggerHaptic('selection');
                setFlipped((f) => !f);
              }}
              onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setFlipped((f) => !f)}
              onTouchStart={(e) => {
                swipeStartX.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (swipeStartX.current === null || !deck) return;
                const dx = (e.changedTouches[0]?.clientX ?? 0) - swipeStartX.current;
                swipeStartX.current = null;
                if (dx < -55 && deckIdx < deck.length - 1) {
                  setFlipped(false);
                  setDeckIdx((i) => i + 1);
                } else if (dx > 55 && deckIdx > 0) {
                  setFlipped(false);
                  setDeckIdx((i) => i - 1);
                }
              }}
              className="min-h-[220px] p-6 rounded-2xl bg-bg-card border border-border-strong flex flex-col justify-center cursor-pointer select-none"
            >
              {!flipped ? (
                <div className="text-center space-y-2">
                  {activeCard.category && (
                    <span className="text-[10px] uppercase tracking-widest text-text-muted">
                      {activeCard.category}
                    </span>
                  )}
                  <h3 className="text-3xl font-bold tracking-tight text-text-primary">
                    {activeCard.word}
                  </h3>
                  {activeCard.pronunciation && (
                    <p className="text-xs text-text-muted italic">{activeCard.pronunciation}</p>
                  )}
                  <p className="text-[11px] text-text-muted pt-4">Tap to reveal meaning</p>
                </div>
              ) : (
                <div className="space-y-3 text-left">
                  <div>
                    <p className="text-xs font-semibold text-text-primary">{activeCard.word}</p>
                    <p className="text-sm text-text-primary mt-1 leading-relaxed">
                      {activeCard.meaning}
                    </p>
                  </div>
                  {activeCard.synonyms.length > 0 && (
                    <p className="text-xs text-text-secondary">
                      <span className="text-text-muted">Synonyms: </span>
                      {activeCard.synonyms.join(', ')}
                    </p>
                  )}
                  {activeCard.antonyms.length > 0 && (
                    <p className="text-xs text-text-secondary">
                      <span className="text-text-muted">Antonyms: </span>
                      {activeCard.antonyms.join(', ')}
                    </p>
                  )}
                  {activeCard.example && (
                    <p className="text-xs text-text-secondary italic border-l-2 border-border-strong pl-3">
                      &ldquo;{activeCard.example}&rdquo;
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-text-muted">
              <button
                type="button"
                disabled={deckIdx === 0}
                onClick={() => {
                  setFlipped(false);
                  setDeckIdx((i) => Math.max(0, i - 1));
                }}
                className="inline-flex items-center gap-1 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="tabular-nums">Recall streak: {stats.recallStreak}</span>
              <button
                type="button"
                disabled={!deck || deckIdx >= deck.length - 1}
                onClick={() => {
                  setFlipped(false);
                  setDeckIdx((i) => i + 1);
                }}
                className="inline-flex items-center gap-1 disabled:opacity-30"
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
            <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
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
                placeholder="/ˈɪp.sə/"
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
              <span className="text-xs text-text-secondary">Category</span>
              <input
                type="text"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                placeholder="e.g., Tone, Rhetoric"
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

      {/* Bulk Import Modal (CSV & JSON) */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import Vocabulary"
        subtitle="Upload a CSV or JSON file, or paste entries below."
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
              onClick={() => handleRunImport(importText)}
              className="flex-1 py-2.5 rounded-xl bg-text-primary text-bg-primary text-xs font-semibold pressable"
            >
              Import Pasted Text
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {importError && (
            <div className="px-3 py-2 rounded-lg border border-border-strong bg-bg-elevated text-xs text-text-primary">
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
          <textarea
            rows={6}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={`word,meaning,pronunciation,synonyms,antonyms,example,category,difficulty\nLaconic,Using very few words,,concise;terse,verbose,His laconic reply ended the debate.,Style,medium`}
            className="w-full px-3 py-2.5 rounded-xl bg-bg-primary border border-border-subtle text-xs font-mono text-text-primary placeholder:text-text-muted resize-none"
          />
          <p className="text-[10px] text-text-muted leading-relaxed">
            Duplicates are automatically skipped. Supports JSON arrays (<code className="text-text-secondary">word, meaning, synonyms, antonyms, example</code>) or CSV (separate multiple synonyms/antonyms with <code className="text-text-secondary">;</code>).
          </p>
        </div>
      </Modal>
    </div>
  );
};
