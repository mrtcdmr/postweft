export const LANG = "tr";
export const WIDTH = 720, HEIGHT = 1280, FPS = 24, DURATION = 10, POSTER = 1;
export const BEAT = 0.5, PROG = "calm", MUSIC_LEVEL = 0.17, MUSIC_TRACK = "synth";
const turkish = LANG === "tr";
export const VOICE = { provider: "piper", model: turkish ? "tr_TR-dfki-medium" : "en_US-lessac-medium" };
export const TITLE = turkish ? "Bir fikrin yolculuğu" : "From idea to video";
export const STEPS = turkish ? ["Fikir", "Ses", "Video"] : ["Idea", "Voice", "Video"];
export const LINES = [
  { at: 0.2, until: 3.2, text: turkish ? "Her video bir fikirle başlar." : "Every video starts with an idea." },
  { at: 3.45, until: 6.5, text: turkish ? "Bir ses, o fikri anlatır." : "A voice tells the story." },
  { at: 6.8, until: 9.9, text: turkish ? "Şimdi sıra senin fikrinde." : "Now it's your turn." },
];
