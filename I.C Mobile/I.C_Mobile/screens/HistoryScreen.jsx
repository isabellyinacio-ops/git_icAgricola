
import React, { useState, useCallback } from 'react';

import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import api from '../src/services/api';
import { useTheme } from '../src/context/ThemeContext';

export default function HistoryScreen({ route }) {
  const { colors, darkMode } = useTheme();

  const [search, setSearch] = useState('');
  const [history, setHistory] = useState([]);

  const usuarioId =
    route?.params?.usuarioId ||
    route?.params?.user?.id ||
    route?.params?.usuario?.id ||
    global.usuarioLogado?.id ||
    global.usuarioLogado?.usuarioId;

  const styles = createStyles(colors, darkMode);

  const loadHistory = async () => {
    try {
      if (!usuarioId) {
        console.log('Usuário não identificado para carregar histórico.');
        return;
      }

      const response = await api.get('/history', {
        params: { usuarioId }
      });

      setHistory(
        Array.isArray(response.data) ? response.data : []
      );

    } catch (error) {
      console.log(
        'Erro ao carregar histórico:',
        error.response?.data || error.message
      );
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [usuarioId])
  );

  const entriesCount = history.filter(
    (h) => h.type === 'Entrada'
  ).length;

  const exitsCount = history.filter(
    (h) => h.type === 'Saída'
  ).length;

  const filteredHistory = history.filter((item) => {
    const produto = String(item.product || '').toLowerCase();
    const tipo = String(item.type || '').toLowerCase();
    const pesquisa = search.toLowerCase();

    return (
      produto.includes(pesquisa) ||
      tipo.includes(pesquisa)
    );
  });

  const renderItem = ({ item }) => {
    const isEntry = item.type === 'Entrada';

    const movementColor = isEntry
      ? colors.primary
      : colors.danger;

    const movementBackground = isEntry
      ? (darkMode ? '#294635' : '#E5F2EA')
      : (darkMode ? '#472C26' : '#FBECE7');

    return (
      <View style={styles.card}>
        <View
          style={[
            styles.iconContainer,
            {
              backgroundColor: movementBackground
            }
          ]}
        >
          <Ionicons
            name={isEntry ? 'arrow-down-circle' : 'arrow-up-circle'}
            size={30}
            color={movementColor}
          />
        </View>

        <View style={styles.info}>
          <View style={styles.topRow}>
            <Text style={styles.product} numberOfLines={1}>
              {item.product}
            </Text>

            <View
              style={[
                styles.typeBadge,
                {
                  backgroundColor: movementBackground
                }
              ]}
            >
              <Text
                style={[
                  styles.type,
                  { color: movementColor }
                ]}
              >
                {item.type}
              </Text>
            </View>
          </View>

          <View style={styles.detailsRow}>
            <Text style={styles.quantity}>
              Quantidade: {item.quantity}
            </Text>

            <Text style={styles.date}>
              {item.date}
            </Text>
          </View>

          <View style={styles.hourRow}>
            <Ionicons
              name="time-outline"
              size={14}
              color={colors.muted}
            />

            <Text style={styles.hour}>
              {item.hour}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>

      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>
            Histórico
          </Text>

          <Text style={styles.subtitle}>
            Movimentações do estoque
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="time-outline"
            size={25}
            color={colors.primary}
          />
        </View>
      </View>

      {/* Pesquisa */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search"
          size={21}
          color={colors.muted}
        />

        <TextInput
          style={styles.searchInput}
          placeholder="Pesquisar movimentações..."
          placeholderTextColor={colors.placeholder}
          value={search}
          onChangeText={setSearch}
        />

        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons
              name="close-circle"
              size={20}
              color={colors.muted}
            />
          </TouchableOpacity>
        )}
      </View>

      {/* Estatísticas */}
      <View style={styles.statsContainer}>
        <View style={styles.statsCard}>
          <View style={styles.statsIconGreen}>
            <Ionicons
              name="arrow-down-circle"
              size={23}
              color={colors.primary}
            />
          </View>

          <Text style={styles.statsNumber}>
            {entriesCount}
          </Text>

          <Text style={styles.statsLabel}>
            Entradas
          </Text>
        </View>

        <View style={styles.statsCard}>
          <View style={styles.statsIconRed}>
            <Ionicons
              name="arrow-up-circle"
              size={23}
              color={colors.danger}
            />
          </View>

          <Text style={styles.statsNumber}>
            {exitsCount}
          </Text>

          <Text style={styles.statsLabel}>
            Saídas
          </Text>
        </View>
      </View>

      {/* Lista de movimentações */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          Movimentações recentes
        </Text>

        <Text style={styles.totalText}>
          {filteredHistory.length} registros
        </Text>
      </View>

      <FlatList
        data={filteredHistory}
        keyExtractor={(item, index) =>
          String(item.id ?? index)
        }
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons
              name="file-tray-outline"
              size={48}
              color={colors.muted}
            />

            <Text style={styles.emptyTitle}>
              Nenhuma movimentação encontrada
            </Text>

            <Text style={styles.emptySubtitle}>
              As movimentações do estoque aparecerão aqui.
            </Text>
          </View>
        }
      />

    </View>
  );
}

const createStyles = (colors, darkMode) =>
  StyleSheet.create({

    container: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 20,
    },

    // Cabeçalho
    header: {
      marginTop: 55,
      marginBottom: 25,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    title: {
      color: colors.title,
      fontSize: 30,
      fontWeight: 'bold',
    },

    subtitle: {
      color: colors.subtitle,
      marginTop: 5,
      fontSize: 15,
    },

    headerIcon: {
      width: 50,
      height: 50,
      backgroundColor: colors.iconBackground,
      borderRadius: 17,
      justifyContent: 'center',
      alignItems: 'center',
    },

    // Pesquisa
    searchContainer: {
      backgroundColor: colors.input,
      height: 56,
      borderRadius: 17,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      marginBottom: 22,
      borderWidth: 1,
      borderColor: colors.border,
    },

    searchInput: {
      flex: 1,
      marginLeft: 10,
      color: colors.text,
      fontSize: 15,
    },

    // Estatísticas
    statsContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 25,
    },

    statsCard: {
      width: '48%',
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 17,
      borderWidth: 1,
      borderColor: colors.border,
    },

    statsIconGreen: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: darkMode ? '#294635' : '#E5F2EA',
      justifyContent: 'center',
      alignItems: 'center',
    },

    statsIconRed: {
      width: 42,
      height: 42,
      borderRadius: 13,
      backgroundColor: darkMode ? '#472C26' : '#FBECE7',
      justifyContent: 'center',
      alignItems: 'center',
    },

    statsNumber: {
      color: colors.title,
      fontSize: 27,
      fontWeight: 'bold',
      marginTop: 12,
    },

    statsLabel: {
      color: colors.muted,
      marginTop: 4,
      fontSize: 14,
    },

    // Seção
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 15,
    },

    sectionTitle: {
      color: colors.title,
      fontSize: 17,
      fontWeight: 'bold',
    },

    totalText: {
      color: colors.muted,
      fontSize: 12,
    },

    listContent: {
      paddingBottom: 35,
      flexGrow: 1,
    },

    // Cartões
    card: {
      backgroundColor: colors.card,
      borderRadius: 19,
      padding: 15,
      marginBottom: 13,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },

    iconContainer: {
      width: 55,
      height: 55,
      borderRadius: 17,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 13,
    },

    info: {
      flex: 1,
    },

    topRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },

    product: {
      color: colors.text,
      fontSize: 16,
      fontWeight: 'bold',
      flex: 1,
      marginRight: 7,
    },

    typeBadge: {
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
    },

    type: {
      fontSize: 11,
      fontWeight: 'bold',
    },

    detailsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 9,
      flexWrap: 'wrap',
    },

    quantity: {
      color: colors.subtitle,
      fontSize: 12,
    },

    date: {
      color: colors.muted,
      fontSize: 12,
    },

    hourRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 7,
    },

    hour: {
      color: colors.muted,
      marginLeft: 5,
      fontSize: 12,
    },

    // Estado vazio
    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 55,
      paddingHorizontal: 20,
    },

    emptyTitle: {
      color: colors.title,
      fontSize: 16,
      fontWeight: 'bold',
      marginTop: 15,
      textAlign: 'center',
    },

    emptySubtitle: {
      color: colors.muted,
      fontSize: 13,
      marginTop: 7,
      textAlign: 'center',
    },

  });
