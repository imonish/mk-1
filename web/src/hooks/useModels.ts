// The models people can pick in the chat box, and which one this browser picked last
// (also the language picked for Translation).
import { useEffect, useState } from 'react';
import { api, type ModelInfo } from '../api';

const KEY = 'mk1.model';
const TARGET_KEY = 'mk1.translateTo';
const FALLBACK: ModelInfo[] = [
  { id: 'reasoning', name: 'Nemotron 3 Ultra', description: 'Thinks it through. For questions, ideas and everyday tasks', ready: true, kind: 'chat' },
];

// Asked once per page load, then shared by every chat box.
let loading: Promise<ModelInfo[]> | null = null;
const loadModels = () => (loading ??= api.listModels().then((l) => (l.length ? l : FALLBACK)).catch(() => FALLBACK));

export function useModels() {
  const [models, setModels] = useState<ModelInfo[]>(FALLBACK);
  const [picked, setPicked] = useState(() => localStorage.getItem(KEY) ?? 'reasoning');
  const [target, setTargetState] = useState(() => localStorage.getItem(TARGET_KEY) ?? 'en');

  useEffect(() => {
    let live = true;
    loadModels().then((l) => live && setModels(l));
    return () => { live = false; };
  }, []);

  // A saved choice that isn't available any more falls back to the first one that is
  const model = models.find((m) => m.id === picked && m.ready) ?? models.find((m) => m.ready) ?? models[0];
  const setModel = (id: string) => {
    localStorage.setItem(KEY, id);
    setPicked(id);
  };
  const setTarget = (code: string) => {
    localStorage.setItem(TARGET_KEY, code);
    setTargetState(code);
  };
  return { models, model, setModel, target, setTarget };
}
