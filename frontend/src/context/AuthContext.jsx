
import {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

import { api } from '../services/api.js';

const Ctx = createContext(null);

export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const [loading, setLoading] = useState(
    Boolean(sessionStorage.getItem('token'))
  );

  // Restore logged-in user when the application loads
  useEffect(() => {
    let isMounted = true;

    const restoreUser = async () => {
      const token = sessionStorage.getItem('token');

      if (!token) {
        if (isMounted) {
          setUser(null);
          setLoading(false);
        }

        return;
      }

      try {
        // api.js automatically adds the /api prefix
        const response = await api('/auth/me/');

        if (!isMounted) return;

        if (response?.ok) {
          const currentUser =
            response.data?.user ?? response.data;

          setUser(currentUser);
        } else {
          // Token is invalid or expired
          sessionStorage.removeItem('token');
          sessionStorage.removeItem('refreshToken');
          setUser(null);
        }
      } catch (error) {
        console.error('Restore user error:', error);

        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    restoreUser();

    return () => {
      isMounted = false;
    };
  }, []);

  // Login
  const login = async (username, password) => {
    try {
      const response = await api('/auth/login/', {
        method: 'POST',
        body: {
          username,
          password,
        },
      });

      if (response?.ok) {
        const accessToken = response.data?.access;
        const refreshToken = response.data?.refresh;
        const loggedInUser = response.data?.user;

        if (!accessToken || !loggedInUser) {
          return {
            ok: false,
            data: {
              detail: 'Invalid login response from server.',
            },
          };
        }

        // Save tokens
        sessionStorage.setItem('token', accessToken);

        if (refreshToken) {
          sessionStorage.setItem('refreshToken', refreshToken);
        }

        // Update authentication state
        setUser(loggedInUser);
        setLoading(false);
      }

      return response;
    } catch (error) {
      console.error('Login error:', error);

      return {
        ok: false,
        data: {
          detail:
            error?.message ||
            'Unable to connect to the server. Please try again.',
        },
      };
    }
  };

  // Logout
  const logout = () => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('refreshToken');

    setUser(null);
    setLoading(false);
  };

  // Update user information if required
  const updateUser = (updatedUser) => {
    setUser((previousUser) => ({
      ...previousUser,
      ...updatedUser,
    }));
  };

  return (
    <Ctx.Provider
      value={{
        user,
        loading,
        login,
        logout,
        updateUser,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
