
import React, { useEffect, useState } from "react";
import { normalizeUsername, validateAccountFields } from "../../utils/validation.js";
import "./Users.css";

// ========================================
// API CONFIGURATION
// ========================================

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const USERS_API = `${API_BASE_URL}/api/users/`;

// ========================================
// GET JWT TOKEN
// ========================================

function getToken() {
  return (
    sessionStorage.getItem("token") ||
    sessionStorage.getItem("access") ||
    localStorage.getItem("accessToken") ||
    localStorage.getItem("access") ||
    ""
  );
}

// ========================================
// API ERROR HANDLER
// ========================================

function getErrorMessage(data, status) {
  if (typeof data === "string") {
    return data;
  }

  if (data?.detail) {
    return data.detail;
  }

  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([key, value]) => {
        const message = Array.isArray(value)
          ? value.join(", ")
          : typeof value === "object" && value !== null
            ? JSON.stringify(value)
            : String(value);

        return `${key}: ${message}`;
      })
      .join("\n");
  }

  return `Request failed (${status})`;
}

// ========================================
// API REQUEST
// ========================================

async function requestUsers(method = "GET", body = null) {
  const token = getToken();

  if (!token) {
    throw new Error("Login session expired. Please login again.");
  }

  const headers = {
    Authorization: `Bearer ${token}`,
  };

  const options = {
    method,
    headers,
  };

  if (body !== null) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;

  try {
    response = await fetch(USERS_API, options);
  } catch {
    throw new Error(
      "Cannot connect to Django server. Please check your backend."
    );
  }

  const responseText = await response.text();

  let data = {};

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = { detail: responseText };
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        "401 Unauthorized. Your login session is invalid or expired. Please login again."
      );
    }

    if (response.status === 403) {
      throw new Error(
        data.detail || "You do not have permission to manage users."
      );
    }

    throw new Error(getErrorMessage(data, response.status));
  }

  return data;
}

// ========================================
// FORMAT USER
// ========================================

function formatUser(user) {
  return {
    id: user.id,
    name: user.first_name || user.username || "Unknown",
    username: user.username || "",
    role: user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : "Admin",
    status: user.is_active === false ? "Inactive" : "Active",
  };
}

// ========================================
// INITIAL FORM
// ========================================

const INITIAL_FORM = {
  name: "",
  username: "",
  email: "",
  phone: "",
  password: "",
  confirm_password: "",
  role: "waiter",
};

// ========================================
// MANAGER USERS COMPONENT
// ========================================

export default function ManagerUsers() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState(INITIAL_FORM);

  // ======================================
  // FETCH USERS
  // ======================================

  async function fetchUsers() {
    try {
      setLoading(true);
      setError("");

      const data = await requestUsers("GET");

      const userList = Array.isArray(data)
        ? data
        : Array.isArray(data.results)
          ? data.results
          : [];

      setUsers(userList.map(formatUser));
    } catch (err) {
      setError(err.message || "Unable to load users.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchUsers();
  }, []);

  // ======================================
  // SEARCH USERS
  // ======================================

  const highlight = (value) => { const term = search.trim(); if (!term) return value; const at = value.toLowerCase().indexOf(term.toLowerCase()); return at < 0 ? value : <>{value.slice(0, at)}<mark>{value.slice(at, at + term.length)}</mark>{value.slice(at + term.length)}</>; };

  const filteredUsers = users.filter((user) =>
    `${user.name} ${user.username} ${user.role}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  // ======================================
  // OPEN FORM
  // ======================================

  function openForm() {
    setForm({ ...INITIAL_FORM });
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  // ======================================
  // CLOSE FORM
  // ======================================

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setError("");
  }

  // ======================================
  // HANDLE INPUT
  // ======================================

  function handleChange(event) {
    const name = event.target.dataset.field || event.target.name;
    const { value } = event.target;

    const cleaned = name === "username"
      ? normalizeUsername(value)
      : name === "phone"
        ? value.replace(/\D/g, "").slice(0, 10)
        : value;
    setForm((previous) => ({
      ...previous,
      [name]: cleaned,
    }));

    setError("");
  }

  // ======================================
  // VALIDATE FORM
  // ======================================

  function validateForm() {
    const result = validateAccountFields({ ...form, first_name: form.name });
    const validationError = Object.values(result.errors)[0] || "";
    const roleError = ["waiter", "kitchen", "cashier"].includes(form.role)
      ? ""
      : "Please select a valid role.";

    return {
      error: validationError || roleError,
      normalized: result.normalized,
    };
  }

  // ======================================
  // CREATE USER
  // ======================================

  async function handleCreateUser(event) {
    event.preventDefault();

    if (saving) return;

    const validation = validateForm();

    if (validation.error) {
      setError(validation.error);
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const payload = {
        ...validation.normalized,
        role: form.role,
      };

      const data = await requestUsers("POST", payload);

      if (!data || !data.id) {
        throw new Error(
          "User creation response is invalid. Check Django serializer."
        );
      }

      const createdUser = formatUser(data);

      setUsers((previous) => {
        if (previous.some((user) => user.id === createdUser.id)) {
          return previous;
        }

        return [...previous, createdUser];
      });

      setSuccess("User created successfully.");

      setForm({ ...INITIAL_FORM });
      setShowForm(false);
    } catch (err) {
      setError(err.message || "User creation failed.");
    } finally {
      setSaving(false);
    }
  }

  // ======================================
  // USER COUNTS
  // ======================================

  const activeCount = users.filter(
    (user) => user.status === "Active"
  ).length;

  const inactiveCount = users.filter(
    (user) => user.status === "Inactive"
  ).length;

  // ======================================
  // UI
  // ======================================

  return (
    <div className="manager-users-page">

      <header className="manager-users-header">
        <div>
          <h1>Users</h1>
          <p>Manage your staff and user accounts.</p>
        </div>

        <button
          type="button"
          className="manager-users-add-btn"
          onClick={openForm}
        >
          + Add User
        </button>
      </header>

      {success && (
        <p className="manager-users-success">{success}</p>
      )}

      {error && !showForm && (
        <p className="manager-users-error">{error}</p>
      )}

      {/* USER STATISTICS */}

      <section className="manager-users-stats">

        <div className="manager-users-stat">
          <p>Total Users</p>
          <h2>{users.length}</h2>
        </div>

        <div className="manager-users-stat">
          <p>Active Users</p>
          <h2>{activeCount}</h2>
        </div>

        <div className="manager-users-stat">
          <p>Inactive Users</p>
          <h2>{inactiveCount}</h2>
        </div>

      </section>

      {/* USERS TABLE */}

      <section className="manager-users-panel">

        <div className="manager-users-panel-header">
          <h2>All Users</h2>

          <input
            type="text"
            placeholder="Search users..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="manager-users-table-wrap">

          <table className="manager-users-table">

            <thead>
              <tr>
                <th>Name</th>
                <th>Username</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (
                <tr>
                  <td colSpan="5" className="manager-users-empty">
                    Loading users...
                  </td>
                </tr>
              ) : filteredUsers.length > 0 ? (
                filteredUsers.map((user) => (
                  <tr key={user.id}>

                    <td>{highlight(user.name)}</td>

                    <td>{highlight(user.username)}</td>

                    <td>{user.role}</td>

                    <td>
                      <span
                        className={`manager-users-status ${user.status.toLowerCase()}`}
                      >
                        {user.status}
                      </span>
                    </td>

                    <td>
                      <button type="button" className="manager-users-action-label" onClick={async () => {
                        const response = await fetch(`${API_BASE_URL}/api/users/${user.id}/`, { method: 'PATCH', headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ is_active: user.status !== 'Active' }) });
                        const result = await response.json().catch(() => ({}));
                        if (!response.ok) window.alert(result.detail || 'Could not update access'); else fetchUsers();
                      }}>{user.status === 'Active' ? 'Remove access' : 'Restore access'}</button>
                      <button type="button" className="manager-users-action-label" onClick={async () => {
                        const password = window.prompt(`Enter a new password for ${user.username} (8-64 characters)`);
                        if (!password) return;
                        const response = await fetch(`${API_BASE_URL}/api/users/${user.id}/password/`, { method: 'POST', headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
                        const result = await response.json().catch(() => ({}));
                        if (!response.ok) window.alert(result.password?.[0] || result.detail || 'Password reset failed'); else window.alert('Password reset successfully');
                      }}>Reset password</button>
                    </td>

                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="manager-users-empty">
                    No users found.
                  </td>
                </tr>
              )}

            </tbody>

          </table>

        </div>
      </section>

      {/* ADD USER MODAL */}

      {showForm && (
        <div className="manager-users-modal-overlay">

          <div className="manager-users-modal">

            <div className="manager-users-modal-header">

              <div>
                <h2>Add New User</h2>
                <p>Create a new staff account.</p>
              </div>

              <button
                type="button"
                className="manager-users-close"
                onClick={closeForm}
                disabled={saving}
              >
                ×
              </button>

            </div>

            <form onSubmit={handleCreateUser} autoComplete="off" noValidate>

              {/* NAME */}

              <div className="manager-users-form-group">

                <label>Full Name</label>

                <input
                  type="text"
                  name="create-user-name"
                  data-field="name"
                  placeholder="Enter full name"
                  value={form.name}
                  onChange={handleChange}
                  minLength={2}
                  maxLength={50}
                  required
                />

              </div>

              {/* USERNAME */}

              <div className="manager-users-form-group">

                <label>Username</label>

                <input
                  type="text"
                  name="create-user-username"
                  data-field="username"
                  placeholder="Example: bala_123"
                  value={form.username}
                  onChange={handleChange}
                  minLength={3}
                  maxLength={30}
                  pattern="[A-Za-z0-9._-]{3,30}"
                  title="Use 3-30 characters: letters, numbers, dots, underscores and hyphens only."
                  autoComplete="off"
                  required
                />

                <small>
                  3-30 characters: letters, numbers, . _ - only.
                </small>

              </div>

              <div className="manager-users-form-group">

                <label>Email</label>

                <input
                  type="email"
                  name="create-user-email"
                  data-field="email"
                  placeholder="ravi.kumar@gmail.com"
                  value={form.email}
                  onChange={handleChange}
                  maxLength={120}
                  autoComplete="off"
                  required
                />

              </div>

              <div className="manager-users-form-group">

                <label>Phone Number</label>

                <input
                  type="tel"
                  name="create-user-phone"
                  data-field="phone"
                  inputMode="numeric"
                  placeholder="Enter 10-digit mobile number"
                  value={form.phone}
                  onChange={handleChange}
                  maxLength={10}
                  autoComplete="off"
                  required
                />

              </div>

              {/* PASSWORD */}

              <div className="manager-users-form-group">

                <label>Password</label>

                <input
                  type="password"
                  name="create-user-password"
                  data-field="password"
                  placeholder="Example: Staff@123"
                  value={form.password}
                  onChange={handleChange}
                  minLength={8}
                  maxLength={64}
                  autoComplete="new-password"
                  required
                />

                <small>
                  Use uppercase, lowercase, number and symbol.
                </small>

              </div>

              <div className="manager-users-form-group">

                <label>Confirm Password</label>

                <input
                  type="password"
                  name="create-user-confirm-password"
                  data-field="confirm_password"
                  placeholder="Confirm password"
                  value={form.confirm_password}
                  onChange={handleChange}
                  maxLength={64}
                  autoComplete="new-password"
                  required
                />

              </div>

              {/* ROLE */}

              <div className="manager-users-form-group">

                <label>Role</label>

                <select
                  name="role"
                  value={form.role}
                  onChange={handleChange}
                >
                  <option value="waiter">Waiter</option>
                  <option value="kitchen">Kitchen</option>
                  <option value="cashier">Cashier</option>
                </select>

              </div>

              {/* ERROR */}

              {error && (
                <p className="manager-users-error">{error}</p>
              )}

              {/* FORM BUTTONS */}

              <div className="manager-users-form-actions">

                <button
                  type="button"
                  className="manager-users-cancel-btn"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="manager-users-create-btn"
                  disabled={saving}
                >
                  {saving ? "Creating..." : "Create User"}
                </button>

              </div>

            </form>

          </div>

        </div>
      )}

    </div>
  );
}
