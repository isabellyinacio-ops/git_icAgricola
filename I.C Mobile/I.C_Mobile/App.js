
import React from 'react';

import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
} from '@react-navigation/native';

import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import LoginScreen from './screens/LoginScreen';
import HomeScreen from './screens/HomeScreen';
import ProductsScreen from './screens/ProductsScreen';
import EntryScreen from './screens/EntryScreen';
import ExitScreen from './screens/ExitScreen';
import HistoryScreen from './screens/HistoryScreen';
import SettingsScreen from './screens/SettingsScreen';

import {
  ThemeProvider,
  useTheme,
} from './src/context/ThemeContext';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function TabNavigator({ route }) {
  const user = route?.params?.user ?? global.usuarioLogado;

  const usuarioId =
    route?.params?.usuarioId ?? user?.id;

  const parametrosUsuario = {
    usuarioId,
    user,
  };

  const { colors, darkMode } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarShowLabel: false,

        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 90,
          paddingTop: 10,
          paddingBottom: 10,
          elevation: 8,
        },

        tabBarIcon: ({ focused }) => {
          let iconName;

          if (route.name === 'Home') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'Produtos') {
            iconName = focused ? 'cube' : 'cube-outline';
          } else if (route.name === 'Entrada') {
            iconName = focused
              ? 'arrow-down-circle'
              : 'arrow-down-circle-outline';
          } else if (route.name === 'Saída') {
            iconName = focused
              ? 'arrow-up-circle'
              : 'arrow-up-circle-outline';
          } else if (route.name === 'Histórico') {
            iconName = focused ? 'time' : 'time-outline';
          } else if (route.name === 'Ajustes') {
            iconName = focused
              ? 'settings'
              : 'settings-outline';
          }

          return (
            <Ionicons
              name={iconName}
              size={24}
              color={
                focused
                  ? (darkMode ? '#3BF67D' : '#146C43')
                  : colors.muted
              }
            />
          );
        },
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        initialParams={parametrosUsuario}
      />

      <Tab.Screen
        name="Produtos"
        component={ProductsScreen}
        initialParams={parametrosUsuario}
      />

      <Tab.Screen
        name="Entrada"
        component={EntryScreen}
        initialParams={parametrosUsuario}
      />

      <Tab.Screen
        name="Saída"
        component={ExitScreen}
        initialParams={parametrosUsuario}
      />

      <Tab.Screen
        name="Histórico"
        component={HistoryScreen}
        initialParams={parametrosUsuario}
      />

      <Tab.Screen
        name="Ajustes"
        component={SettingsScreen}
        initialParams={parametrosUsuario}
      />
    </Tab.Navigator>
  );
}

function AppNavigation() {
  const { colors, darkMode } = useTheme();

  const navigationTheme = {
    ...(darkMode ? DarkTheme : DefaultTheme),

    colors: {
      ...(darkMode ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.background,
      card: colors.card,
      text: colors.text,
      border: colors.border,
      primary: colors.primary,
    },
  };

  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen
          name="Login"
          component={LoginScreen}
        />

        <Stack.Screen
          name="App"
          component={TabNavigator}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppNavigation />
    </ThemeProvider>
  );
}
