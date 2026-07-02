import { useNavigate } from "react-router-dom";

export default function ProfileScreen() {
  const navigate = useNavigate();
  const username = localStorage.getItem("username") || "Guest";
  
  return (
    <div className="p-16 pt-20 flex flex-col items-center bg-stone-50 rounded-3xl shadow-sm border border-stone-200 w-full max-w-2xl text-center relative">
      <button onClick={() => navigate("/")} className="absolute top-8 left-8 text-stone-500 hover:text-stone-800 transition-colors flex items-center gap-2 font-medium">
        ← Back
      </button>
      <div className="w-24 h-24 bg-orange-200 rounded-full flex items-center justify-center text-4xl text-orange-800 font-bold mb-6">
        {username.charAt(0).toUpperCase()}
      </div>
      <h2 className="text-3xl font-serif text-slate-800 mb-2">Hello, {username}!</h2>
      <p className="text-stone-500">Welcome to your personal profile page.</p>
    </div>
  );
}
