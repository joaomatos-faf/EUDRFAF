"use client";

import React from "react";
import { ClientSelectAutocomplete } from "../ClientSelectAutocomplete";
import { useTranslation } from "../../hooks/useTranslation";

interface UserFormProps {
  newAdminUser: string;
  setNewAdminUser: (val: string) => void;
  newAdminPass: string;
  setNewAdminPass: (val: string) => void;
  newAdminFullName: string;
  setNewAdminFullName: (val: string) => void;
  newAdminRole: "admin" | "user" | "client";
  setNewAdminRole: (role: "admin" | "user" | "client") => void;
  newAdminClientName?: string;
  setNewAdminClientName?: (val: string) => void;
  adminErrorMsg: string;
  adminSuccessMsg: string;
  onAddUser: (e: React.FormEvent) => void;
}

export function UserForm({
  newAdminUser,
  setNewAdminUser,
  newAdminPass,
  setNewAdminPass,
  newAdminFullName,
  setNewAdminFullName,
  newAdminRole,
  setNewAdminRole,
  newAdminClientName = "",
  setNewAdminClientName,
  adminErrorMsg,
  adminSuccessMsg,
  onAddUser,
}: UserFormProps) {
  const { tr } = useTranslation();
  return (
    <form onSubmit={onAddUser} style={{ background: "var(--canvas)", border: "1px solid var(--line)", borderRadius: "12px", padding: "16px", marginBottom: "24px" }}>
      <h4 style={{ margin: "0 0 12px", fontSize: "13px", color: "var(--forest-950)", fontWeight: 700 }}>➕ {tr("Cadastrar Novo Usuário", "Register New User")}</h4>
      <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "12px" }}>
        <div className="modal-grid-two">
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
            {tr("Usuário (login) *", "Username (login) *")}
            <input
              type="text"
              value={newAdminUser}
              onChange={(e) => setNewAdminUser(e.target.value)}
              placeholder="Ex: belco"
              style={{ width: "100%", marginTop: "4px", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)", fontSize: "13px", background: "var(--surface)" }}
            />
          </label>
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
            {tr("Senha *", "Password *")}
            <input
              type="text"
              value={newAdminPass}
              onChange={(e) => setNewAdminPass(e.target.value)}
              placeholder="Ex: faf123"
              style={{ width: "100%", marginTop: "4px", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)", fontSize: "13px", background: "var(--surface)" }}
            />
          </label>
        </div>
        <div className="modal-grid-two">
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
            {tr("Nome Completo *", "Full Name *")}
            <input
              type="text"
              value={newAdminFullName}
              onChange={(e) => setNewAdminFullName(e.target.value)}
              placeholder="Ex: Belco Mogi"
              style={{ width: "100%", marginTop: "4px", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)", fontSize: "13px", background: "var(--surface)" }}
            />
          </label>
          <label style={{ fontSize: "11px", fontWeight: 700, color: "var(--forest-950)" }}>
            {tr("Perfil de Acesso *", "Access Profile *")}
            <select
              value={newAdminRole}
              onChange={(e) => setNewAdminRole(e.target.value as "admin" | "user" | "client")}
              style={{ width: "100%", marginTop: "4px", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--line)", fontSize: "13px", background: "var(--surface)" }}
            >
              <option value="user">{tr("Usuário Operador (App + Contratos)", "Operator User (App + Contracts)")}</option>
              <option value="admin">{tr("Administrador ADM (Acesso Total)", "Administrator (Full Access)")}</option>
              <option value="client">🏢 {tr("Cliente / Importador (Apenas Portal)", "Client / Importer (Portal Only)")}</option>
            </select>
          </label>
        </div>

        {newAdminRole === "client" && setNewAdminClientName && (
          <div>
            <ClientSelectAutocomplete
              value={newAdminClientName}
              onChange={(name) => setNewAdminClientName(name)}
              label={tr("Nome da Empresa do Cliente (para vincular contratos)", "Client Company Name (to link contracts)")}
              placeholder={tr("Selecione uma empresa europeia ou cadastre nova...", "Select a European company or register a new one...")}
              required={true}
            />
          </div>
        )}
      </div>

      {adminErrorMsg && <p style={{ color: "var(--danger)", fontSize: "12px", margin: "0 0 10px", fontWeight: 600 }}>{adminErrorMsg}</p>}
      {adminSuccessMsg && <p style={{ color: "var(--success)", fontSize: "12px", margin: "0 0 10px", fontWeight: 600 }}>{adminSuccessMsg}</p>}

      <button
        type="submit"
        style={{ width: "100%", padding: "10px", borderRadius: "6px", background: "var(--forest-900)", color: "#fff", border: 0, fontWeight: 700, fontSize: "12px", cursor: "pointer" }}
      >
        {tr("Salvar Novo Usuário", "Save New User")}
      </button>
    </form>
  );
}
