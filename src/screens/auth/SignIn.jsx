import { useState } from "react";
import { useNavigate } from "react-router-dom";

import Screen from "../../components/ui/Screen";
import BrandMark from "../../components/ui/BrandMark";
import BackButton from "../../components/ui/BackButton";
import Field from "../../components/ui/Field";
import PrimaryButton from "../../components/ui/PrimaryButton";
import Divider from "../../components/ui/Divider";

export default function SignIn() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = () => {
    // Default fallback
    if (email === "admin@gmail.com" && password === "admin123") {
      localStorage.setItem("username", "Admin");
      navigate("/");
      return;
    }

    const users = JSON.parse(localStorage.getItem("users") || "[]");
    const user = users.find(u => u.email === email && u.password === password);
    
    if (user) {
      localStorage.setItem("username", user.name);
      navigate("/");
    } else {
      alert("Invalid credentials.");
    }
  };

  return (
    <Screen>
      <div className="flex justify-between items-center mb-8">
        <BackButton onClick={() => navigate("/signin")} />
        <BrandMark />
      </div>

      <h1 className="text-3xl font-serif mb-8">Sign In</h1>

      <div className="space-y-5">
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      <button className="text-sm text-slate-600 mt-2">
        Forgot password?
      </button>

      <div className="mt-7">
        <PrimaryButton onClick={handleLogin}>Login</PrimaryButton>
      </div>

      <Divider label="OR" />

      <button
        onClick={() => navigate("/signup")}
        className="text-sm text-stone-500 mt-auto pt-6"
      >
        Don’t have an account? <b>Sign Up</b>
      </button>
    </Screen>
  );
}