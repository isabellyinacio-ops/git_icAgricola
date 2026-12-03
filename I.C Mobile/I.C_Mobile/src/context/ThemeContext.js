
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

const ThemeContext = createContext();

export function ThemeProvider({ children }) {
  const [darkMode, setDarkMode] = useState(false);
  const [themeLoaded, setThemeLoaded] = useState(false);

  // Carrega o tema salvo no celular
  useEffect(() => {
    async function carregarTema() {
      try {
        const temaSalvo = await AsyncStorage.getItem('@ic_agricola_dark_mode');

        if (temaSalvo !== null) {
          setDarkMode(temaSalvo === 'true');
        }
      } catch (error) {
        console.log('Erro ao carregar tema:', error);
      } finally {
        setThemeLoaded(true);
      }
    }

    carregarTema();
  }, []);

  // Salva a preferência sempre que o tema mudar
  useEffect(() => {
    if (!themeLoaded) return;

    async function salvarTema() {
      try {
        await AsyncStorage.setItem(
          '@ic_agricola_dark_mode',
          String(darkMode)
        );
      } catch (error) {
        console.log('Erro ao salvar tema:', error);
      }
    }

    salvarTema();
  }, [darkMode, themeLoaded]);

  const colors = darkMode
    ? {
        tabBar: '#1E3B2A',
        background: '#10251A',
        card: '#1E3B2A',
        title: '#FFFFFF',
        text: '#FFFFFF',
        subtitle: '#A7B9AD',
        muted: '#A7B9AD',
        border: '#31513D',
        iconBackground: '#294635',
        input: '#294635',
        placeholder: '#A7B9AD',
        primary: '#4CAF70',
        danger: '#C66B4E',
      }
    : {
        tabBar: '#FFFFFF',
        background: '#F3F7F4',
        card: '#FFFFFF',
        title: '#173D29',
        text: '#173D29',
        subtitle: '#829489',
        muted: '#829489',
        border: '#E8EFEA',
        iconBackground: '#E5F2EA',
        input: '#FFFFFF',
        placeholder: '#829489',
        primary: '#146C43',
        danger: '#C66B4E',
      };

  return (
    <ThemeContext.Provider
      value={{
        darkMode,
        setDarkMode,
        colors,
        themeLoaded,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error(
      'useTheme precisa ser utilizado dentro de ThemeProvider.'
    );
  }

  return context;
}
