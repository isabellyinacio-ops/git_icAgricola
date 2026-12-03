
import React, { useState, useCallback } from 'react';

import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
} from 'react-native';

import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import api from '../src/services/api';
import { useTheme } from '../src/context/ThemeContext';

export default function ProductsScreen({
  route,
  usuarioId: usuarioIdProp,
  user,
}) {
  const { colors, darkMode } = useTheme();

  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedProduto, setSelectedProduto] = useState(null);

  const usuarioId =
    usuarioIdProp ??
    route?.params?.usuarioId ??
    route?.params?.user?.id ??
    route?.params?.usuario?.id;

  const loadProducts = useCallback(async () => {
    if (!usuarioId) {
      setProducts([]);
      setErrorMessage(
        'ID do usuário não recebido. Verifique a navegação após o login.'
      );
      setLoading(false);
      console.log('Produtos: usuarioId não foi recebido na tela.');
      return;
    }

    try {
      setLoading(true);
      setErrorMessage('');

      const response = await api.get('/products', {
        params: {
          usuarioId: usuarioId,
        },
      });

      if (!Array.isArray(response.data)) {
        throw new Error('A API não retornou uma lista de produtos.');
      }

      setProducts(
        response.data.map((item) => ({
          ...item,
          name: item.nome ?? '',
          category: item.categoria_nome ?? 'Sem categoria',
          stock: Number(item.quantidade ?? 0),
          price: Number(item.preco_unitario ?? 0),
          code: item.codigo ?? null,
        }))
      );

    } catch (error) {
      console.log(
        'Erro ao buscar produtos:',
        error.response?.data || error.message
      );

      setProducts([]);

      setErrorMessage(
        error.response?.data?.message ||
        'Não foi possível carregar os produtos.'
      );

    } finally {
      setLoading(false);
    }
  }, [usuarioId]);

  useFocusEffect(
    useCallback(() => {
      loadProducts();
    }, [loadProducts])
  );

  const termo = search.trim().toLowerCase();

  const filteredProducts = products.filter((item) => {
    return (
      item.name.toLowerCase().includes(termo) ||
      item.category.toLowerCase().includes(termo)
    );
  });

  const formatarPreco = (preco) =>
    preco.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

  const renderProduct = ({ item }) => {
    const estoqueBaixo = item.stock <= 5;

    return (
      <TouchableOpacity
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
        activeOpacity={0.85}
        onPress={() => setSelectedProduto(item)}
      >
        {/* Ícone do produto */}
        <View
          style={[
            styles.imageContainer,
            {
              backgroundColor: darkMode ? '#294635' : '#EAF4ED',
            },
          ]}
        >
          <View
            style={[
              styles.productIcon,
              {
                backgroundColor: darkMode ? '#365843' : '#D9EDE0',
              },
            ]}
          >
            <Ionicons
              name="cube-outline"
              size={42}
              color={colors.primary}
            />
          </View>

          <View
            style={[
              styles.stockBadge,
              {
                backgroundColor: estoqueBaixo
                  ? darkMode ? '#49352F' : '#FFF0EA'
                  : colors.iconBackground,
              },
            ]}
          >
            <Text
              style={[
                styles.stockText,
                {
                  color: estoqueBaixo
                    ? '#D97757'
                    : colors.primary,
                },
              ]}
            >
              {item.stock} un.
            </Text>
          </View>
        </View>

        <View style={styles.content}>
          {/* Nome e categoria */}
          <Text style={[styles.name, { color: colors.title }]}>
            {item.name || 'Produto sem nome'}
          </Text>

          <Text style={[styles.category, { color: colors.subtitle }]}>
            {item.category}
          </Text>

          {/* Informações */}
          <View style={styles.infoRow}>
            <View
              style={[
                styles.infoCard,
                { backgroundColor: colors.iconBackground },
              ]}
            >
              <Ionicons
                name="cube-outline"
                size={18}
                color={colors.primary}
              />

              <Text style={[styles.infoText, { color: colors.text }]}>
                Estoque
              </Text>
            </View>

            <View
              style={[
                styles.infoCard,
                { backgroundColor: colors.iconBackground },
              ]}
            >
              <Ionicons
                name="barcode-outline"
                size={18}
                color={colors.primary}
              />

              <Text style={[styles.infoText, { color: colors.text }]}>
                {item.code || 'S/C'}
              </Text>
            </View>
          </View>

          {/* Preço e situação */}
          <View style={styles.bottomRow}>
            <Text style={[styles.price, { color: colors.primary }]}>
              {formatarPreco(item.price)}
            </Text>

            <View
              style={[
                styles.statusContainer,
                {
                  backgroundColor: estoqueBaixo
                    ? darkMode ? '#49352F' : '#FFF0EA'
                    : colors.iconBackground,
                },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: estoqueBaixo
                      ? '#D97757'
                      : '#16A34A',
                  },
                ]}
              />

              <Text
                style={[
                  styles.stockStatus,
                  {
                    color: estoqueBaixo
                      ? '#D97757'
                      : colors.primary,
                  },
                ]}
              >
                {estoqueBaixo ? 'Estoque baixo' : 'Disponível'}
              </Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background },
      ]}
    >
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.title }]}>
            Produtos
          </Text>

          <Text style={[styles.subtitle, { color: colors.subtitle }]}>
            Consulte os produtos cadastrados
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.filterButton,
            { backgroundColor: colors.iconBackground },
          ]}
          onPress={() => setSearch('')}
          accessibilityLabel="Limpar pesquisa"
        >
          <Ionicons
            name="close-outline"
            size={24}
            color={colors.primary}
          />
        </TouchableOpacity>
      </View>

      {/* Pesquisa */}
      <View
        style={[
          styles.searchContainer,
          {
            backgroundColor: colors.input,
            borderColor: colors.border,
          },
        ]}
      >
        <Ionicons
          name="search-outline"
          size={22}
          color={colors.muted}
        />

        <TextInput
          style={[
            styles.searchInput,
            { color: colors.text },
          ]}
          placeholder="Pesquisar produtos ou categorias..."
          placeholderTextColor={colors.placeholder}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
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

      {/* Quantidade de produtos */}
      {!loading && !errorMessage && (
        <View style={styles.listHeader}>
          <Text style={[styles.listTitle, { color: colors.title }]}>
            Seus produtos
          </Text>

          <Text style={[styles.productCount, { color: colors.muted }]}>
            {filteredProducts.length} encontrados
          </Text>
        </View>
      )}

      {/* Carregamento */}
      {loading ? (
        <View style={styles.emptyContainer}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
          />

          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Carregando produtos...
          </Text>
        </View>

      ) : errorMessage ? (

        <View style={styles.emptyContainer}>
          <Ionicons
            name="alert-circle-outline"
            size={48}
            color="#D97757"
          />

          <Text style={[styles.emptyText, { color: colors.text }]}>
            {errorMessage}
          </Text>

          <TouchableOpacity
            style={[
              styles.retryButton,
              { backgroundColor: colors.primary },
            ]}
            onPress={loadProducts}
          >
            <Text style={styles.retryText}>
              Tentar novamente
            </Text>
          </TouchableOpacity>
        </View>

      ) : (

        <FlatList
          data={filteredProducts}
          keyExtractor={(item, index) =>
            String(item.id ?? index)
          }
          renderItem={renderProduct}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons
                name="file-tray-outline"
                size={48}
                color={colors.muted}
              />

              <Text style={[styles.emptyText, { color: colors.muted }]}>
                {search
                  ? 'Nenhum produto encontrado para essa pesquisa.'
                  : 'Nenhum produto cadastrado.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Modal com QR Code do produto selecionado */}
      <Modal
        visible={selectedProduto !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedProduto(null)}
      >
        <View style={styles.qrModalBg}>
          <View
            style={[
              styles.qrModalCard,
              { backgroundColor: colors.card },
            ]}
          >
            <TouchableOpacity
              style={styles.qrCloseIcon}
              onPress={() => setSelectedProduto(null)}
              accessibilityLabel="Fechar QR Code"
            >
              <Ionicons
                name="close"
                size={26}
                color={colors.muted}
              />
            </TouchableOpacity>

            <Ionicons
              name="qr-code-outline"
              size={38}
              color={colors.primary}
            />

            <Text
              style={[
                styles.qrModalTitle,
                { color: colors.title },
              ]}
            >
              {selectedProduto?.name || 'Produto'}
            </Text>

            <Text
              style={[
                styles.qrModalSubtitle,
                { color: colors.subtitle },
              ]}
            >
              Identificação do produto
            </Text>

            <View
              style={[
                styles.qrCodeContainer,
                {
                  backgroundColor: '#FFFFFF',
                  borderColor: colors.border,
                },
              ]}
            >
              {selectedProduto?.id != null ? (
                <QRCode
                  value={String(selectedProduto.id)}
                  size={190}
                  color="#000000"
                  backgroundColor="#FFFFFF"
                />
              ) : (
                <Text style={styles.qrMissingId}>
                  Este produto não possui um ID disponível para gerar o QR Code.
                </Text>
              )}
            </View>

            {selectedProduto?.id != null && (
              <Text
                style={[
                  styles.qrIdText,
                  { color: colors.primary },
                ]}
              >
                ID: {String(selectedProduto.id)}
              </Text>
            )}

            <Text
              style={[
                styles.qrInstruction,
                { color: colors.subtitle },
              ]}
            >
              Escaneie este código para identificar o produto no sistema.
            </Text>

            <TouchableOpacity
              style={[
                styles.qrCloseButton,
                { backgroundColor: colors.primary },
              ]}
              onPress={() => setSelectedProduto(null)}
            >
              <Text style={styles.qrCloseText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
  },

  header: {
    marginTop: 55,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 25,
  },

  title: {
    fontSize: 30,
    fontWeight: 'bold',
  },

  subtitle: {
    marginTop: 5,
    fontSize: 14,
  },

  filterButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },

  searchContainer: {
    height: 58,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 25,
    borderWidth: 1,
  },

  searchInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14,
  },

  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },

  listTitle: {
    fontSize: 19,
    fontWeight: 'bold',
  },

  productCount: {
    fontSize: 12,
  },

  card: {
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1,
    elevation: 2,
    shadowColor: '#0D4D2C',
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },

  imageContainer: {
    width: '100%',
    height: 115,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },

  productIcon: {
    width: 72,
    height: 72,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },

  stockBadge: {
    position: 'absolute',
    top: 15,
    right: 15,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },

  stockText: {
    fontSize: 13,
    fontWeight: 'bold',
  },

  content: {
    padding: 18,
  },

  name: {
    fontSize: 20,
    fontWeight: 'bold',
  },

  category: {
    marginTop: 5,
    fontSize: 14,
  },

  infoRow: {
    flexDirection: 'row',
    marginTop: 18,
    gap: 10,
  },

  infoCard: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },

  infoText: {
    marginLeft: 7,
    fontSize: 12,
  },

  bottomRow: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },

  price: {
    fontSize: 21,
    fontWeight: 'bold',
  },

  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    gap: 6,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  stockStatus: {
    fontSize: 11,
    fontWeight: '600',
  },

  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 25,
    gap: 12,
  },

  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },

  retryButton: {
    borderRadius: 12,
    paddingHorizontal: 22,
    paddingVertical: 12,
    marginTop: 8,
  },

  retryText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },

  listContent: {
    paddingBottom: 35,
    flexGrow: 1,
  },

  // Modal de QR Code
  qrModalBg: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },

  qrModalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 25,
    padding: 25,
    alignItems: 'center',
    elevation: 10,
  },

  qrCloseIcon: {
    alignSelf: 'flex-end',
    marginBottom: 10,
  },

  qrModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 12,
  },

  qrModalSubtitle: {
    fontSize: 14,
    marginTop: 6,
  },

  qrCodeContainer: {
    padding: 15,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 22,
    minWidth: 220,
    minHeight: 220,
    justifyContent: 'center',
    alignItems: 'center',
  },

  qrMissingId: {
    color: '#C65D42',
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 180,
  },

  qrIdText: {
    fontSize: 15,
    fontWeight: 'bold',
    marginTop: 15,
  },

  qrInstruction: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },

  qrCloseButton: {
    paddingVertical: 13,
    paddingHorizontal: 45,
    borderRadius: 14,
    marginTop: 22,
    width: '100%',
    alignItems: 'center',
  },

  qrCloseText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
});
