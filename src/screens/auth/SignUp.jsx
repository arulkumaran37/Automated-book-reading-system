import { useState } from "react";
import { useNavigate } from "react-router-dom";

import Screen from "../../components/ui/Screen";
import BrandMark from "../../components/ui/BrandMark";
import BackButton from "../../components/ui/BackButton";
import Field from "../../components/ui/Field";
import PrimaryButton from "../../components/ui/PrimaryButton";
import Divider from "../../components/ui/Divider";

export default function SignUp() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");

  const handleRegister = () => {
    if (!email || !password || !name) {
      alert("Please fill all fields");
      return;
    }
    const users = JSON.parse(localStorage.getItem("users") || "[]");
    if (users.find(u => u.email === email)) {
      alert("User already exists!");
      return;
    }
    users.push({ email, password, name });
    localStorage.setItem("users", JSON.stringify(users));
    
    // Auto-login after registration
    localStorage.setItem("username", name);
    navigate("/");
  };

  return (
    <Screen>
      <div className="flex justify-between items-center mb-8">
        <BackButton onClick={() => navigate("/signin")} />
        <BrandMark />
      </div>

      <h1 className="text-3xl font-serif mb-6">Sign Up</h1>

      <div className="space-y-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      <div className="mt-6">
        <PrimaryButton onClick={handleRegister}>
          Create Account
        </PrimaryButton>
      </div>

      <Divider label="OR" />

      <button
        onClick={() => navigate("/signin")}
        className="text-sm text-stone-500 mt-auto"
      >
        Already have account? Login
      </button>
    </Screen>
  );
}