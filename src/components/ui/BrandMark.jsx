import { Volume2 } from "lucide-react";

export default function BrandMark() {
  return (
    <div className="flex items-center gap-2">
      {/* Logo */}
      <img
        src="/Logo-book.png"
        alt="Book Vault Logo"
        className="w-10 h-10 rounded-xl object-cover"
      />

     
      <button
        aria-label="Read screen aloud"
        className="w-9 h-9 flex items-center justify-center rounded-full text-stone-700 hover:bg-stone-200 transition"
        onClick={() => {
          const text = document.body.innerText;
          const speech = new SpeechSynthesisUtterance(text);
          speechSynthesis.speak(speech);
        }}
      >
        <Volume2 className="w-5 h-5" />
      </button>
    </div>
  );
}