
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import api from '../src/services/api';
import { useTheme } from '../src/context/ThemeContext';

export default function HomeScreen({ navigation, route }) {
  const { colors, darkMode } = useTheme();

  const [dashboard, setDashboard] = useState({
    totalProducts: 0,
    lowStockCount: 0,
    totalQuantity: 0,
    totalValue: 0,
    recentActivities: [],
  });

  const [loading, setLoading] = useState(true);

  const usuarioId =
    route?.params?.usuarioId ||
    route?.params?.user?.id ||
    route?.params?.usuario?.id ||
    global.usuarioLogado?.id ||
    global.usuarioLogado?.usuarioId;

  const loadDashboard = async () => {
    try {
      if (!usuarioId) {
        console.log('ID do usuário não encontrado.');
        return;
      }

      const response = await api.get(`/dashboard/${usuarioId}`);

      setDashboard({
        totalProducts: response.data.totalProducts || 0,
        lowStockCount: response.data.lowStockCount || 0,
        totalQuantity: response.data.totalQuantity || 0,
        totalValue: response.data.totalValue || 0,
        recentActivities: Array.isArray(response.data.recentActivities)
          ? response.data.recentActivities
          : [],
      });
    } catch (error) {
      console.log(
        'Erro ao carregar dashboard:',
        error.response?.data || error.message
      );
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [usuarioId])
  );

  const formatCurrency = (value) => {
    return Number(value || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  };

  const getActivityIcon = (tipo) => {
    return tipo === 'Entrada'
      ? 'arrow-down-circle'
      : 'arrow-up-circle';
  };

  const getActivityColor = (tipo) => {
    return tipo === 'Entrada' ? '#4CAF70' : '#C66B4E';
  };

  const getActivityBackground = (tipo) => {
    if (darkMode) {
      return tipo === 'Entrada' ? '#294B37' : '#49352F';
    }

    return tipo === 'Entrada' ? '#E5F2EA' : '#FBECE7';
  };

  const renderStatCard = (title, value, icon, description) => (
    <View
      style={[
        styles.statCard,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.statTop}>
        <View
          style={[
            styles.statIcon,
            { backgroundColor: colors.iconBackground },
          ]}
        >
          <Ionicons
            name={icon}
            size={23}
            color={colors.primary}
          />
        </View>
      </View>

      <Text style={[styles.statValue, { color: colors.title }]}>
        {value}
      </Text>

      <Text style={[styles.statTitle, { color: colors.text }]}>
        {title}
      </Text>

      <Text style={[styles.statDescription, { color: colors.muted }]}>
        {description}
      </Text>
    </View>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
    >
      {/* CABEÇALHO */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.greeting, { color: colors.subtitle }]}>
            Bem-vindo(a)!
          </Text>

          <Text style={[styles.title, { color: colors.title }]}>
            Visão Geral
          </Text>

          <Text style={[styles.subtitle, { color: colors.subtitle }]}>
            Acompanhe seu estoque agrícola
          </Text>
        </View>

        <View
          style={[
            styles.headerIcon,
            { backgroundColor: colors.iconBackground },
          ]}
        >
          <Ionicons
            name="leaf-outline"
            size={27}
            color={colors.primary}
          />
        </View>
      </View>

      {/* RESUMO */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.title }]}>
          Resumo do estoque
        </Text>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
          />

          <Text style={[styles.loadingText, { color: colors.muted }]}>
            Carregando informações...
          </Text>
        </View>
      ) : (
        <>
          {/* CARDS DO ESTOQUE */}
          <View style={styles.statsGrid}>
            {renderStatCard(
              'Produtos cadastrados',
              dashboard.totalProducts,
              'cube-outline',
              'Total de produtos'
            )}

            {renderStatCard(
              'Quantidade em estoque',
              dashboard.totalQuantity,
              'layers-outline',
              'Unidades disponíveis'
            )}

            {renderStatCard(
              'Estoque baixo',
              dashboard.lowStockCount,
              'alert-circle-outline',
              'Produtos com até 10 unidades'
            )}

            {renderStatCard(
              'Valor em estoque',
              formatCurrency(dashboard.totalValue),
              'wallet-outline',
              'Valor total dos produtos'
            )}
          </View>

          {/* ALERTA DE ESTOQUE */}
          {dashboard.lowStockCount > 0 && (
            <View
              style={[
                styles.warningCard,
                darkMode && {
                  backgroundColor: '#3D3524',
                  borderColor: '#66532D',
                },
              ]}
            >
              <View
                style={[
                  styles.warningIcon,
                  darkMode && { backgroundColor: '#514326' },
                ]}
              >
                <Ionicons
                  name="warning-outline"
                  size={23}
                  color="#D6A84F"
                />
              </View>

              <View style={styles.warningInfo}>
                <Text
                  style={[
                    styles.warningTitle,
                    darkMode && { color: '#E8C477' },
                  ]}
                >
                  Atenção ao estoque!
                </Text>

                <Text
                  style={[
                    styles.warningText,
                    darkMode && { color: '#D5BD87' },
                  ]}
                >
                  Existem {dashboard.lowStockCount} produto(s)
                  com estoque baixo.
                </Text>
              </View>
            </View>
          )}

          {/* MOVIMENTAÇÕES RECENTES */}
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.title }]}>
              Movimentações recentes
            </Text>

            <TouchableOpacity
              onPress={() => navigation.navigate('Histórico')}
            >
              <Text style={[styles.seeAll, { color: colors.primary }]}>
                Ver todas
              </Text>
            </TouchableOpacity>
          </View>

          {dashboard.recentActivities.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="file-tray-outline"
                size={35}
                color={colors.muted}
              />

              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Nenhuma movimentação registrada.
              </Text>
            </View>
          ) : (
            dashboard.recentActivities.map((item, index) => (
              <View
                key={item.id?.toString() || index.toString()}
                style={[
                  styles.activityCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.activityIcon,
                    {
                      backgroundColor: getActivityBackground(item.tipo),
                    },
                  ]}
                >
                  <Ionicons
                    name={getActivityIcon(item.tipo)}
                    size={25}
                    color={getActivityColor(item.tipo)}
                  />
                </View>

                <View style={styles.activityInfo}>
                  <Text
                    style={[
                      styles.activityProduct,
                      { color: colors.title },
                    ]}
                  >
                    {item.produto}
                  </Text>

                  <Text
                    style={[
                      styles.activityDetails,
                      { color: colors.subtitle },
                    ]}
                  >
                    {item.tipo} • Quantidade: {item.quantidade}
                  </Text>

                  <Text
                    style={[
                      styles.activityDate,
                      { color: colors.muted },
                    ]}
                  >
                    {item.data
                      ? new Date(item.data).toLocaleString('pt-BR')
                      : ''}
                  </Text>
                </View>

                <Text
                  style={[
                    styles.activityType,
                    { color: getActivityColor(item.tipo) },
                  ]}
                >
                  {item.tipo}
                </Text>
              </View>
            ))
          )}

          {/* ATALHOS */}
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.title }]}>
              Acesso rápido
            </Text>
          </View>

          <View style={styles.shortcutsContainer}>
            <TouchableOpacity
              style={[
                styles.shortcutCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => navigation.navigate('Produtos')}
            >
              <View
                style={[
                  styles.shortcutIcon,
                  { backgroundColor: colors.iconBackground },
                ]}
              >
                <Ionicons
                  name="cube-outline"
                  size={25}
                  color={colors.primary}
                />
              </View>

              <Text style={[styles.shortcutText, { color: colors.text }]}>
                Produtos
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.shortcutCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => navigation.navigate('Entrada')}
            >
              <View
                style={[
                  styles.shortcutIcon,
                  { backgroundColor: colors.iconBackground },
                ]}
              >
                <Ionicons
                  name="arrow-down-circle-outline"
                  size={25}
                  color={colors.primary}
                />
              </View>

              <Text style={[styles.shortcutText, { color: colors.text }]}>
                Entrada
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.shortcutCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => navigation.navigate('Saída')}
            >
              <View
                style={[
                  styles.shortcutIcon,
                  { backgroundColor: colors.iconBackground },
                ]}
              >
                <Ionicons
                  name="arrow-up-circle-outline"
                  size={25}
                  color={colors.primary}
                />
              </View>

              <Text style={[styles.shortcutText, { color: colors.text }]}>
                Saída
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      <View style={{ height: 30 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },

  header: {
    marginTop: 55,
    marginBottom: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  greeting: {
    fontSize: 14,
    fontWeight: '500',
  },

  title: {
    fontSize: 30,
    fontWeight: 'bold',
    marginTop: 4,
  },

  subtitle: {
    fontSize: 14,
    marginTop: 5,
  },

  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
    marginTop: 8,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },

  statCard: {
    width: '48%',
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
  },

  statTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  statIcon: {
    width: 43,
    height: 43,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },

  statValue: {
    fontSize: 23,
    fontWeight: 'bold',
    marginTop: 13,
  },

  statTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    marginTop: 5,
  },

  statDescription: {
    fontSize: 11,
    marginTop: 5,
  },

  warningCard: {
    backgroundColor: '#FFF8E8',
    borderRadius: 17,
    padding: 15,
    marginTop: 8,
    marginBottom: 25,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F2E4BE',
  },

  warningIcon: {
    width: 42,
    height: 42,
    backgroundColor: '#FCEFCB',
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },

  warningInfo: {
    flex: 1,
  },

  warningTitle: {
    color: '#94620D',
    fontWeight: 'bold',
    fontSize: 14,
  },

  warningText: {
    color: '#A47A32',
    fontSize: 12,
    marginTop: 4,
  },

  seeAll: {
    fontSize: 13,
    fontWeight: 'bold',
  },

  activityCard: {
    borderRadius: 17,
    padding: 14,
    marginBottom: 11,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },

  activityIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },

  activityInfo: {
    flex: 1,
  },

  activityProduct: {
    fontSize: 14,
    fontWeight: 'bold',
  },

  activityDetails: {
    fontSize: 11,
    marginTop: 4,
  },

  activityDate: {
    fontSize: 11,
    marginTop: 4,
  },

  activityType: {
    fontSize: 11,
    fontWeight: 'bold',
    marginLeft: 5,
  },

  emptyCard: {
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
  },

  emptyText: {
    fontSize: 13,
    marginTop: 10,
    textAlign: 'center',
  },

  shortcutsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  shortcutCard: {
    width: '31%',
    borderRadius: 18,
    paddingVertical: 17,
    alignItems: 'center',
    borderWidth: 1,
  },

  shortcutIcon: {
    width: 45,
    height: 45,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },

  shortcutText: {
    fontSize: 12,
    fontWeight: 'bold',
    marginTop: 9,
  },

  loadingContainer: {
    paddingVertical: 50,
    alignItems: 'center',
  },

  loadingText: {
    marginTop: 12,
    fontSize: 13,
  },
});
