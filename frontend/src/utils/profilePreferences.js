const STORAGE_KEY = 'dinesuite.profile.preferences.v1';

export const PROFILE_PREFERENCES_EVENT = 'dinesuite-profile-preferences';

const DEFAULTS = {
  showContactDetails: true,
  showAccountStatus: true,
};

export function readProfilePreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      showContactDetails: saved.showContactDetails !== false,
      showAccountStatus: saved.showAccountStatus !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveProfilePreferences(preferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    return false;
  }

  window.dispatchEvent(new Event(PROFILE_PREFERENCES_EVENT));
  return true;
}
