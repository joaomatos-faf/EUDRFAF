"use client";

import { useEffect, useState } from "react";
import { recordAuditLog } from "../lib/auditLogger";
import type { UserProfile } from "../lib/types";
import { useTranslation } from "./useTranslation";

export type { UserProfile };

export function useUserManagement(onUserLoggedIn?: (fullName: string) => void) {
  const { tr } = useTranslation();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [loggedUserKey, setLoggedUserKey] = useState("");
  const [loggedUserName, setLoggedUserName] = useState<string>("");
  const [loggedUserRole, setLoggedUserRole] = useState<"admin" | "user" | "client">("user");
  const [loggedClientName, setLoggedClientName] = useState<string>("");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  const [showAdminModal, setShowAdminModal] = useState(false);
  const [usersMap, setUsersMap] = useState<Record<string, UserProfile>>({});
  const [newAdminUser, setNewAdminUser] = useState("");
  const [newAdminPass, setNewAdminPass] = useState("");
  const [newAdminFullName, setNewAdminFullName] = useState("");
  const [newAdminRole, setNewAdminRole] = useState<"admin" | "user" | "client">("user");
  const [newAdminClientName, setNewAdminClientName] = useState("");
  const [adminErrorMsg, setAdminErrorMsg] = useState("");
  const [adminSuccessMsg, setAdminSuccessMsg] = useState("");

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editUsernameInput, setEditUsernameInput] = useState("");
  const [editFullNameInput, setEditFullNameInput] = useState("");
  const [editRoleInput, setEditRoleInput] = useState<"admin" | "user" | "client">("user");
  const [editClientNameInput, setEditClientNameInput] = useState("");
  const [editNewPassInput, setEditNewPassInput] = useState("");
  const [editingCurrentPassInput, setEditingCurrentPassInput] = useState("");

  const saveUsers = async (
    updated: Record<string, UserProfile & { previousUsername?: string }>
  ) => {
    setUsersMap(updated);
    try {
      await fetch("/api/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ users: updated }),
      });
    } catch {}
  };

  const loadUsersList = async () => {
    try {
      const res = await fetch("/api/users", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        if (data?.users && typeof data.users === "object") {
          setUsersMap(data.users);
        }
      }
    } catch {}
  };

  useEffect(() => {
    if (isAuthenticated !== true || loggedUserRole !== "admin") return;
    let active = true;
    fetch("/api/users", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.users && typeof data.users === "object") {
          setUsersMap(data.users);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, loggedUserRole]);

  useEffect(() => {
    const checkServerSession = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data?.authenticated && data.user) {
            const { userKey, fullName, role, clientName } = data.user;
            setIsAuthenticated(true);
            setLoggedUserKey(userKey);
            setLoggedUserName(fullName);
            setLoggedUserRole(role);
            setLoggedClientName(clientName || "");
            sessionStorage.setItem("faf_eudr_auth", "true");
            sessionStorage.setItem("faf_eudr_user_name", fullName);
            sessionStorage.setItem("faf_eudr_user_key", userKey);
            sessionStorage.setItem("faf_eudr_user_role", role);
            if (clientName) sessionStorage.setItem("faf_eudr_client_name", clientName);
            if (onUserLoggedIn) onUserLoggedIn(fullName);
            return;
          }
        }
        // Sessão ausente ou expirada no servidor: limpa cache local para evitar estado inconsistente
        sessionStorage.removeItem("faf_eudr_auth");
        sessionStorage.removeItem("faf_eudr_user_name");
        sessionStorage.removeItem("faf_eudr_user_key");
        sessionStorage.removeItem("faf_eudr_user_role");
        sessionStorage.removeItem("faf_eudr_client_name");
        setIsAuthenticated(false);
        return;
      } catch {
        // Fallback offline apenas em caso de erro de rede
      }

      const auth = sessionStorage.getItem("faf_eudr_auth");
      if (auth === "true") {
        setIsAuthenticated(true);
        const savedName = sessionStorage.getItem("faf_eudr_user_name");
        const savedKey = sessionStorage.getItem("faf_eudr_user_key");
        const savedRole = sessionStorage.getItem("faf_eudr_user_role") as "admin" | "user" | "client";
        const savedClient = sessionStorage.getItem("faf_eudr_client_name");
        if (savedName && onUserLoggedIn) onUserLoggedIn(savedName);
        if (savedName) setLoggedUserName(savedName);
        if (savedKey) setLoggedUserKey(savedKey);
        if (savedRole) setLoggedUserRole(savedRole);
        if (savedClient) setLoggedClientName(savedClient);
      } else {
        setIsAuthenticated(false);
      }
    };

    checkServerSession();
  }, []);

  const handleLogin = async (e?: React.FormEvent): Promise<boolean> => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    const userKey = loginUsername.trim().toLowerCase();

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: userKey, password: loginPassword }),
      });

      const data = await res.json();
      if (res.ok && data?.success && data?.user) {
        const { fullName, role, clientName } = data.user;
        sessionStorage.setItem("faf_eudr_auth", "true");
        sessionStorage.setItem("faf_eudr_user_name", fullName);
        sessionStorage.setItem("faf_eudr_user_key", userKey);
        sessionStorage.setItem("faf_eudr_user_role", role);
        if (clientName) sessionStorage.setItem("faf_eudr_client_name", clientName);
        setIsAuthenticated(true);
        setLoggedUserKey(userKey);
        setLoggedUserName(fullName);
        setLoggedUserRole(role);
        setLoggedClientName(clientName || "");
        if (onUserLoggedIn) onUserLoggedIn(fullName);
        setLoginError("");

        recordAuditLog(userKey, fullName, "LOGIN", "ACESSO", `Usuário @${userKey} (${fullName}) realizou login via sessão segura.`);
        return true;
      } else {
        setLoginError(
          res.status === 429
            ? tr("Muitas tentativas de login. Aguarde alguns minutos e tente novamente.", "Too many login attempts. Wait a few minutes and try again.")
            : res.status === 400
              ? tr("Informe usuário e senha.", "Enter your username and password.")
              : tr("Usuário ou senha incorretos.", "Incorrect username or password."),
        );
        return false;
      }
    } catch {
      setLoginError(tr("Erro de conexão ao autenticar. Tente novamente.", "Connection error while signing in. Please try again."));
      return false;
    }
  };

  const handleLogout = () => {
    const currentName = sessionStorage.getItem("faf_eudr_user_name") || loggedUserName || loggedUserKey;
    recordAuditLog(loggedUserKey, currentName, "LOGOUT", "ACESSO", `Usuário @${loggedUserKey} encerrou a sessão.`);
    try {
      fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {}
    sessionStorage.removeItem("faf_eudr_auth");
    sessionStorage.removeItem("faf_eudr_user_name");
    sessionStorage.removeItem("faf_eudr_user_key");
    sessionStorage.removeItem("faf_eudr_user_role");
    sessionStorage.removeItem("faf_eudr_client_name");
    setIsAuthenticated(false);
    setLoggedUserKey("");
    setLoggedUserName("");
    setLoggedUserRole("user");
    setLoggedClientName("");
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = newAdminUser.trim().toLowerCase();
    const cleanName = newAdminFullName.trim();
    if (!cleanUser || !newAdminPass.trim() || !cleanName) {
      setAdminErrorMsg(tr("Preencha Usuário, Nome/Sobrenome e Senha.", "Fill in Username, Full Name and Password."));
      return;
    }
    const updated = {
      ...usersMap,
      [cleanUser]: {
        pass: newAdminPass.trim(),
        fullName: cleanName,
        role: newAdminRole,
        clientName: newAdminRole === "client" ? newAdminClientName.trim() || cleanName : undefined,
      },
    };
    await saveUsers(updated);

    const currentUser = loggedUserKey || "admin";
    const currentName = sessionStorage.getItem("faf_eudr_user_name") || currentUser;
    recordAuditLog(currentUser, currentName, "USER_CREATED", "USUARIOS", `Criou novo usuário @${cleanUser} (${cleanName}) com perfil ${newAdminRole}.`);

    setNewAdminUser("");
    setNewAdminFullName("");
    setNewAdminPass("");
    setNewAdminRole("user");
    setNewAdminClientName("");
    setAdminErrorMsg("");
    setAdminSuccessMsg(tr(`Usuário "${cleanUser}" (${cleanName}) criado com sucesso!`, `User "${cleanUser}" (${cleanName}) created successfully!`));
    setTimeout(() => setAdminSuccessMsg(""), 3000);
    loadUsersList();
  };

  const handleStartEdit = (userKey: string, profile: UserProfile) => {
    setEditingUser(userKey);
    setEditUsernameInput(userKey);
    const name = profile.fullName || userKey.toUpperCase();
    const role = profile.role || "user";
    const clientName = profile.clientName || "";
    setEditFullNameInput(name);
    setEditRoleInput(role);
    setEditClientNameInput(clientName);
    setEditNewPassInput("");
    setEditingCurrentPassInput("");
    setAdminErrorMsg("");
  };

  const handleDeleteUser = async (userKey: string) => {
    if (Object.keys(usersMap).length <= 1) {
      alert(tr("Você não pode excluir todos os usuários!", "You cannot delete every user!"));
      return;
    }
    const updated = { ...usersMap };
    delete updated[userKey];
    await saveUsers(updated);

    const currentUser = loggedUserKey || "admin";
    const currentName = sessionStorage.getItem("faf_eudr_user_name") || currentUser;
    recordAuditLog(currentUser, currentName, "USER_UPDATED", "USUARIOS", `Excluiu o usuário @${userKey}.`);
    loadUsersList();
  };

  const handleAdminUpdateUser = async (oldUserKey: string) => {
    const newCleanUser = editUsernameInput.trim().toLowerCase();
    const cleanName = editFullNameInput.trim();
    if (!newCleanUser) {
      setAdminErrorMsg(tr("Informe o Usuário (login).", "Enter the username (login)."));
      return;
    }
    if (!cleanName) {
      setAdminErrorMsg(tr("Informe o Nome Completo.", "Enter the full name."));
      return;
    }

    if (newCleanUser !== oldUserKey && usersMap[newCleanUser]) {
      setAdminErrorMsg(tr(`O usuário (login) "${newCleanUser}" já existe.`, `The username "${newCleanUser}" already exists.`));
      return;
    }

    const profile = usersMap[oldUserKey];
    if (!profile) return;

    const newPass = editNewPassInput.trim() || "";

    const updated: Record<string, UserProfile & { previousUsername?: string }> = { ...usersMap };
    if (newCleanUser !== oldUserKey) {
      delete updated[oldUserKey];
    }

    updated[newCleanUser] = {
      pass: newPass,
      fullName: cleanName,
      role: editRoleInput,
      clientName: editRoleInput === "client" ? editClientNameInput.trim() || cleanName : undefined,
      ...(newCleanUser !== oldUserKey && !editNewPassInput.trim()
        ? { previousUsername: oldUserKey }
        : {}),
    };

    await saveUsers(updated);

    const currentUser = loggedUserKey || "admin";
    const currentName = sessionStorage.getItem("faf_eudr_user_name") || currentUser;
    recordAuditLog(currentUser, currentName, "USER_UPDATED", "USUARIOS", `Atualizou informações do usuário @${newCleanUser} (${cleanName}).`);

    if (oldUserKey === loggedUserKey) {
      sessionStorage.setItem("faf_eudr_user_key", newCleanUser);
      sessionStorage.setItem("faf_eudr_user_name", cleanName);
      sessionStorage.setItem("faf_eudr_user_role", editRoleInput);
      if (editRoleInput === "client") {
        sessionStorage.setItem("faf_eudr_client_name", editClientNameInput.trim() || cleanName);
        setLoggedClientName(editClientNameInput.trim() || cleanName);
      }
      setLoggedUserKey(newCleanUser);
      setLoggedUserRole(editRoleInput);
      if (onUserLoggedIn) onUserLoggedIn(cleanName);
    }

    setEditingUser(null);
    setEditUsernameInput("");
    setEditFullNameInput("");
    setEditClientNameInput("");
    setEditNewPassInput("");
    setAdminErrorMsg("");
    setAdminSuccessMsg(tr(`Usuário "${newCleanUser}" atualizado com sucesso!`, `User "${newCleanUser}" updated successfully!`));
    setTimeout(() => setAdminSuccessMsg(""), 3000);
    loadUsersList();
  };

  const handleChangePassword = async (userKey: string) => {
    if (!editNewPassInput.trim()) {
      setAdminErrorMsg(tr("Informe a nova senha.", "Enter the new password."));
      return;
    }

    const profile = usersMap[userKey];
    if (!profile) {
      setAdminErrorMsg(tr("Usuário não encontrado.", "User not found."));
      return;
    }

    const fullName = profile.fullName || userKey;
    const role = profile.role || "user";
    const clientName = profile.clientName;
    const updated = { ...usersMap, [userKey]: { pass: editNewPassInput.trim(), fullName, role, clientName } };
    await saveUsers(updated);

    recordAuditLog(userKey, fullName, "PASSWORD_CHANGED", "USUARIOS", `Usuário @${userKey} alterou sua senha.`);

    setEditingUser(null);
    setEditingCurrentPassInput("");
    setEditNewPassInput("");
    setAdminErrorMsg("");
    setAdminSuccessMsg(tr("Sua senha foi alterada com sucesso!", "Your password was changed successfully!"));
    setTimeout(() => setAdminSuccessMsg(""), 3000);
    loadUsersList();
  };

  return {
    isAuthenticated,
    loggedUserKey,
    loggedUserName,
    loggedUserRole,
    loggedClientName,
    loginUsername,
    setLoginUsername,
    loginPassword,
    setLoginPassword,
    loginError,
    showAdminModal,
    setShowAdminModal,
    usersMap,
    newAdminUser,
    setNewAdminUser,
    newAdminPass,
    setNewAdminPass,
    newAdminFullName,
    setNewAdminFullName,
    newAdminRole,
    setNewAdminRole,
    newAdminClientName,
    setNewAdminClientName,
    adminErrorMsg,
    adminSuccessMsg,
    editingUser,
    setEditingUser,
    editUsernameInput,
    setEditUsernameInput,
    editFullNameInput,
    setEditFullNameInput,
    editRoleInput,
    setEditRoleInput,
    editClientNameInput,
    setEditClientNameInput,
    editNewPassInput,
    setEditNewPassInput,
    editingCurrentPassInput,
    setEditingCurrentPassInput,
    handleLogin,
    handleLogout,
    handleAddUser,
    handleStartEdit,
    handleDeleteUser,
    handleAdminUpdateUser,
    handleChangePassword,
  };
}
