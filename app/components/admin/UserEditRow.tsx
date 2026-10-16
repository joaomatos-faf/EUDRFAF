"use client";

import React from "react";
import { ClientSelectAutocomplete } from "../ClientSelectAutocomplete";
import type { UserProfile } from "../../lib/types";
import { useTranslation } from "../../hooks/useTranslation";

interface UserEditRowProps {
  userKey: string;
  profile: UserProfile | string;
  loggedUserRole: "admin" | "user" | "client";
  idx: number;
  totalCount: number;
  editingUser: string | null;
  setEditingUser: (userKey: string | null) => void;
  editUsernameInput: string;
  setEditUsernameInput: (val: string) => void;
  editFullNameInput: string;
  setEditFullNameInput: (val: string) => void;
  editRoleInput: "admin" | "user" | "client";
  setEditRoleInput: (role: "admin" | "user" | "client") => void;
  editClientNameInput?: string;
  setEditClientNameInput?: (val: string) => void;
  editNewPassInput: string;
  setEditNewPassInput: (val: string) => void;
  editingCurrentPassInput: string;
  setEditingCurrentPassInput: (val: string) => void;
  onStartEdit: (userKey: string, profile: UserProfile) => void;
  onDeleteUser: (userKey: string) => void;
  onAdminUpdateUser: (oldUserKey: string) => void;
  onChangePassword: (userKey: string) => void;
}

export function UserEditRow({
  userKey,
  profile,
  loggedUserRole,
  idx,
  totalCount,
  editingUser,
  setEditingUser,
  editUsernameInput,
  setEditUsernameInput,
  editFullNameInput,
  setEditFullNameInput,
  editRoleInput,
  setEditRoleInput,
  editClientNameInput = "",
  setEditClientNameInput,
  editNewPassInput,
  setEditNewPassInput,
  editingCurrentPassInput,
  setEditingCurrentPassInput,
  onStartEdit,
  onDeleteUser,
  onAdminUpdateUser,
  onChangePassword,
}: UserEditRowProps) {
  const { tr } = useTranslation();
  const profileObj: UserProfile = typeof profile === "string"
    ? { pass: profile, fullName: userKey.toUpperCase(), role: "user" }
    : profile;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "12px 14px",
        background: idx % 2 === 0 ? "var(--surface)" : "var(--canvas)",
        borderBottom: idx === totalCount - 1 ? 0 : "1px solid var(--line)",
        fontSize: "13px",
      }}
    >
      <div className="user-item-row">
        <div>
          <strong style={{ color: "var(--forest-950)", wordBreak: "break-all" }}>{userKey}</strong>
          <span style={{ color: "var(--forest-800)", marginLeft: "6px", fontSize: "12px", fontWeight: 650, wordBreak: "break-word" }}>
            ({profileObj.fullName || userKey})
          </span>
          {profileObj.role === "admin" ? (
            <span style={{ marginLeft: "6px", fontSize: "10px", background: "var(--forest-100)", color: "var(--forest-900)", padding: "2px 6px", borderRadius: "4px", fontWeight: 800 }}>ADM</span>
          ) : profileObj.role === "client" ? (
            <span style={{ marginLeft: "6px", fontSize: "10px", background: "#e0f2fe", color: "#0369a1", padding: "2px 6px", borderRadius: "4px", fontWeight: 800 }}>{tr("CLIENTE", "CLIENT")} ({profileObj.clientName || tr("Geral", "General")})</span>
          ) : null}
        </div>
        <div className="user-item-actions">
          <button
            onClick={() => {
              if (editingUser === userKey) {
                setEditingUser(null);
              } else {
                onStartEdit(userKey, profileObj);
              }
            }}
            style={{ color: "var(--forest-900)", border: 0, background: "transparent", cursor: "pointer", fontSize: "11.5px", fontWeight: 700 }}
          >
            {loggedUserRole === "admin" ? `✏️ ${tr("Editar", "Edit")}` : `🔑 ${tr("Alterar Senha", "Change Password")}`}
          </button>
          {loggedUserRole === "admin" && (
            <button
              onClick={() => onDeleteUser(userKey)}
              style={{ color: "var(--danger)", border: 0, background: "transparent", cursor: "pointer", fontSize: "11.5px", fontWeight: 700 }}
            >
              🗑️ {tr("Excluir", "Delete")}
            </button>
          )}
        </div>
      </div>

      {editingUser === userKey && (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "4px", padding: "12px", background: "rgba(0,0,0,0.03)", borderRadius: "8px", border: "1px solid var(--line)" }}>
          {loggedUserRole === "admin" ? (
            <>
              <div className="modal-grid-two">
                <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
                  {tr("Usuário (login) *", "Username (login) *")}
                  <input
                    type="text"
                    value={editUsernameInput}
                    onChange={(e) => setEditUsernameInput(e.target.value)}
                    placeholder="Ex: gabi.isidoro"
                    style={{ width: "100%", marginTop: "4px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                  />
                </label>
                <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
                  {tr("Nome Completo *", "Full Name *")}
                  <input
                    type="text"
                    value={editFullNameInput}
                    onChange={(e) => setEditFullNameInput(e.target.value)}
                    placeholder={tr("Nome e Sobrenome", "First and Last Name")}
                    style={{ width: "100%", marginTop: "4px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                  />
                </label>
              </div>
              <div className="modal-grid-two">
                <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
                  {tr("Perfil de Acesso", "Access Profile")}
                  <select
                    value={editRoleInput}
                    onChange={(e) => setEditRoleInput(e.target.value as "admin" | "user" | "client")}
                    style={{ width: "100%", marginTop: "4px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                  >
                    <option value="user">{tr("Usuário Operador (App + Contratos)", "Operator User (App + Contracts)")}</option>
                    <option value="admin">{tr("Administrador ADM (Acesso Total)", "Administrator (Full Access)")}</option>
                    <option value="client">🏢 {tr("Cliente / Importador (Apenas Portal)", "Client / Importer (Portal Only)")}</option>
                  </select>
                </label>
                <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
                  {tr("Nova Senha (opcional)", "New Password (optional)")}
                  <input
                    type="text"
                    value={editNewPassInput}
                    onChange={(e) => setEditNewPassInput(e.target.value)}
                    placeholder={tr("Deixe em branco para manter", "Leave blank to keep current")}
                    style={{ width: "100%", marginTop: "4px", padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                  />
                </label>
              </div>

              {editRoleInput === "client" && setEditClientNameInput && (
                <div>
                  <ClientSelectAutocomplete
                    value={editClientNameInput}
                    onChange={(name) => setEditClientNameInput(name)}
                    label={tr("Nome da Empresa do Cliente (para vincular contratos)", "Client Company Name (to link contracts)")}
                    placeholder={tr("Selecione uma empresa europeia ou cadastre nova...", "Select a European company or register a new one...")}
                  />
                </div>
              )}
              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: "4px" }}>
                <button
                  onClick={() => onAdminUpdateUser(userKey)}
                  style={{ padding: "6px 14px", background: "var(--forest-900)", color: "#fff", border: 0, borderRadius: "4px", fontSize: "12px", fontWeight: 700, cursor: "pointer" }}
                >
                  {tr("Salvar Alterações", "Save Changes")}
                </button>
                <button
                  onClick={() => setEditingUser(null)}
                  style={{ padding: "6px 10px", background: "transparent", color: "var(--muted)", border: "1px solid var(--line)", borderRadius: "4px", fontSize: "12px", cursor: "pointer" }}
                >
                  {tr("Cancelar", "Cancel")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="modal-grid-two">
                <input
                  type="password"
                  placeholder={tr("Senha Atual", "Current Password")}
                  value={editingCurrentPassInput}
                  onChange={(e) => setEditingCurrentPassInput(e.target.value)}
                  autoFocus
                  style={{ padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                />
                <input
                  type="password"
                  placeholder={tr("Nova Senha", "New Password")}
                  value={editNewPassInput}
                  onChange={(e) => setEditNewPassInput(e.target.value)}
                  style={{ padding: "6px 10px", borderRadius: "4px", border: "1px solid var(--line)", fontSize: "12px", background: "var(--surface)" }}
                />
              </div>
              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                <button
                  onClick={() => onChangePassword(userKey)}
                  style={{ padding: "6px 12px", background: "var(--forest-900)", color: "#fff", border: 0, borderRadius: "4px", fontSize: "12px", fontWeight: 700, cursor: "pointer" }}
                >
                  {tr("Confirmar Alteração", "Confirm Change")}
                </button>
                <button
                  onClick={() => setEditingUser(null)}
                  style={{ padding: "6px 10px", background: "transparent", color: "var(--muted)", border: "1px solid var(--line)", borderRadius: "4px", fontSize: "12px", cursor: "pointer" }}
                >
                  {tr("Cancelar", "Cancel")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
