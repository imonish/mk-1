// Central settings. Flip USE_MOCK to false once the FastAPI backend is running.
export const USE_MOCK = false;

// Backend address (used only when USE_MOCK is false). Set it in a .env file:
//   VITE_API_URL=https://your-backend.example.com
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

export const OWNER = {
  name: 'Monish Kumar',
  // Kept out of the code on purpose: anything here is readable in the public website files.
  email: '',
  phone: '',
};

export const MODEL_NAME = 'NVIDIA Nemotron 3 Ultra'; // also answers the "Coding" choice (CODING_MODEL in backend/.env)
export const CODING_BACKUP_NAME = 'MiniMax M3.1 Flash'; // Coding's backup when NVIDIA is busy (CODING_FALLBACK_MODEL)
export const TRANSLATION_MODEL_NAME = 'NVIDIA Riva Translate'; // the "Translation" choice (TRANSLATION_MODEL)
export const IMAGE_MODEL_NAME = 'FLUX.2 klein'; // the "AI Image" choice (IMAGE_URL)
export const DAILY_LIMIT = 50;
