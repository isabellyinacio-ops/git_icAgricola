
import React, { useState } from 'react';

import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import api from '../src/services/api';
import QRCodeScannerModal from '../src/components/QRCodeScannerModal';
import { useTheme } from '../src/context/ThemeContext';

export default function EntryScreen({ navigation, route }) {
  const { colors, darkMode } = useTheme();

  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const usuarioId =
    route?.params?.usuarioId ??
    route?.params?.user?.id ??
    route?.params?.usuario?.id ??
    global.usuarioLogado?.id ??
    global.usuarioLogado?.usuarioId;

  // Estilos dinâmicos
  const styles = createStyles(colors, darkMode);

  // Tratamento da leitura do QR Code
  const handleReadQRCode = async (data) => {
    setIsScannerOpen(false);

    if (!usuarioId) {
      Alert.alert(
        'Erro',
        'Não foi possível identificar o usuário. Faça login novamente.'
      );
      return;
    }

    try {
      const response = await api.get(
        `/produto/code/${encodeURIComponent(data)}`,
        {
          params: {
            usuarioId: usuarioId,
          },
        }
      );

      const produto = response.data;

      setProduct({
        ...produto,
        id: produto.id,
        name: produto.name ?? produto.nome ?? '',
        code: produto.code ?? produto.codigo ?? '',
        stock: Number(produto.stock ?? produto.quantidade ?? 0),
      });

      setQuantity('');

      Alert.alert(
        'Sucesso',
        `Produto "${produto.name ?? produto.nome}" encontrado!`
      );

    } catch (error) {
      console.log(
        'Erro ao localizar produto pelo QR Code:',
        error.response?.data || error.message
      );

      setProduct(null);

      Alert.alert(
        'Não encontrado',
        error.response?.data?.message ||
          'Nenhum produto cadastrado com este código.'
      );
    }
  };

  // Confirmação da entrada
  const handleConfirmEntry = async () => {
    if (!product) {
      Alert.alert(
        'Aviso',
        'Escaneie um produto via QR Code antes de continuar.'
      );
      return;
    }

    const quantidade = Number(quantity);

    if (
      !quantity.trim() ||
      !Number.isInteger(quantidade) ||
      quantidade <= 0
    ) {
      Alert.alert(
        'Erro',
        'Insira uma quantidade inteira e maior que zero.'
      );
      return;
    }

    if (!usuarioId) {
      Alert.alert(
        'Erro',
        'Não foi possível identificar o usuário. Faça login novamente.'
      );
      return;
    }

    try {
      await api.post('/stock/move', {
        usuarioId: usuarioId,
        productId: product.id,
        type: 'Entrada',
        quantity: quantidade,
      });

      setProduct((produtoAtual) => ({
        ...produtoAtual,
        stock: Number(produtoAtual.stock) + quantidade,
      }));

      setQuantity('');

      Alert.alert(
        'Sucesso',
        'Entrada registrada com sucesso!',
        [
          {
            text: 'OK',
            onPress: () => navigation.navigate('Home'),
          },
        ]
      );

    } catch (error) {
      console.log(
        'Erro ao registrar entrada:',
        error.response?.data || error.message
      );

      Alert.alert(
        'Erro',
        error.response?.data?.message ||
          'Erro ao registrar entrada.'
      );
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Cabeçalho */}
      <View style={styles.header}>
        <Text style={styles.title}>
          Entrada de Estoque
        </Text>

        <Text style={styles.subtitle}>
          Registre novos produtos no estoque
        </Text>
      </View>

      {/* Leitor QR Code */}
      <TouchableOpacity
        style={styles.qrButton}
        onPress={() => setIsScannerOpen(true)}
        activeOpacity={0.85}
      >
        <View style={styles.qrContent}>
          <View style={styles.qrIcon}>
            <Ionicons
              name="qr-code-outline"
              size={30}
              color="#FFFFFF"
            />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.qrTitle}>
              Ler QR Code
            </Text>

            <Text style={styles.qrSubtitle}>
              Escanear produto para entrada
            </Text>
          </View>
        </View>

        <Ionicons
          name="chevron-forward"
          size={22}
          color="#FFFFFF"
        />
      </TouchableOpacity>

      {/* Produto selecionado */}
      <Text style={styles.sectionTitle}>
        Produto Selecionado
      </Text>

      {product ? (
        <View style={styles.productCard}>
          <View style={styles.productIcon}>
            <Ionicons
              name="cube-outline"
              size={30}
              color={colors.primary}
            />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.productName}>
              {product.name}
            </Text>

            <Text style={styles.productCode}>
              Código: {product.code || 'S/C'}
            </Text>

            <Text style={styles.productStock}>
              Estoque atual: {product.stock}
            </Text>
          </View>

          <Ionicons
            name="checkmark-circle"
            size={24}
            color="#16A34A"
          />
        </View>
      ) : (
        <View style={styles.emptyProduct}>
          <View style={styles.emptyIcon}>
            <Ionicons
              name="cube-outline"
              size={30}
              color={colors.muted}
            />
          </View>

          <Text style={styles.emptyText}>
            Nenhum produto selecionado.
          </Text>

          <Text style={styles.emptySubtitle}>
            Utilize o botão acima para escanear o QR Code do produto.
          </Text>
        </View>
      )}

      {/* Quantidade */}
      <Text style={styles.sectionTitle}>
        Quantidade
      </Text>

      <View style={styles.inputContainer}>
        <Ionicons
          name="add-circle-outline"
          size={22}
          color={colors.primary}
        />

        <TextInput
          style={styles.input}
          placeholder="Digite a quantidade"
          placeholderTextColor={colors.placeholder}
          keyboardType="numeric"
          value={quantity}
          onChangeText={setQuantity}
        />
      </View>

      {/* Resumo */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <View style={styles.summaryIcon}>
            <Ionicons
              name="clipboard-outline"
              size={22}
              color={colors.primary}
            />
          </View>

          <Text style={styles.summaryTitle}>
            Resumo da Entrada
          </Text>
        </View>

        <View style={styles.summaryDivider} />

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>
            Produto
          </Text>

          <Text style={styles.summaryValue}>
            {product?.name || '-'}
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>
            Quantidade
          </Text>

          <Text style={styles.summaryValue}>
            {quantity || 0}
          </Text>
        </View>

        <View style={styles.summaryDivider} />

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabelFinal}>
            Estoque Final
          </Text>

          <Text style={styles.summaryValueGreen}>
            {(Number(product?.stock) || 0) +
              (Number(quantity) || 0)}
          </Text>
        </View>
      </View>

      {/* Confirmar entrada */}
      <TouchableOpacity
        style={styles.confirmButton}
        onPress={handleConfirmEntry}
        activeOpacity={0.85}
      >
        <Ionicons
          name="checkmark-circle-outline"
          size={23}
          color="#FFFFFF"
        />

        <Text style={styles.confirmText}>
          Confirmar Entrada
        </Text>
      </TouchableOpacity>

      {/* Modal da câmera */}
      <QRCodeScannerModal
        visible={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onReadCode={handleReadQRCode}
      />

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// Estilos adaptados ao tema
const createStyles = (colors, darkMode) =>
  StyleSheet.create({

    container: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: 20,
    },

    contentContainer: {
      paddingBottom: 20,
    },

    header: {
      marginTop: 55,
      marginBottom: 25,
    },

    title: {
      color: colors.title,
      fontSize: 28,
      fontWeight: 'bold',
    },

    subtitle: {
      color: colors.subtitle,
      marginTop: 6,
      fontSize: 14,
    },

    // QR Code
    qrButton: {
      backgroundColor: colors.primary,
      borderRadius: 20,
      padding: 18,
      marginTop: 5,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      elevation: 3,
      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 3,
      },
      shadowOpacity: darkMode ? 0.2 : 0.12,
      shadowRadius: 5,
    },

    qrContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      flex: 1,
    },

    qrIcon: {
      width: 52,
      height: 52,
      backgroundColor: darkMode ? '#315C40' : '#0D4D2C',
      borderRadius: 15,
      justifyContent: 'center',
      alignItems: 'center',
    },

    qrTitle: {
      color: '#FFFFFF',
      fontSize: 17,
      fontWeight: 'bold',
    },

    qrSubtitle: {
      color: '#DCEFE3',
      marginTop: 4,
      fontSize: 12,
    },

    // Títulos das seções
    sectionTitle: {
      color: colors.title,
      fontSize: 19,
      fontWeight: 'bold',
      marginTop: 30,
      marginBottom: 15,
    },

    // Produto selecionado
    productCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 17,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      elevation: 2,
      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: darkMode ? 0.15 : 0.05,
      shadowRadius: 5,
    },

    productIcon: {
      width: 58,
      height: 58,
      backgroundColor: colors.iconBackground,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 14,
    },

    productName: {
      color: colors.text,
      fontSize: 17,
      fontWeight: 'bold',
    },

    productCode: {
      color: colors.muted,
      marginTop: 5,
      fontSize: 13,
    },

    productStock: {
      color: colors.primary,
      marginTop: 7,
      fontSize: 13,
      fontWeight: 'bold',
    },

    // Produto vazio
    emptyProduct: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 24,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },

    emptyIcon: {
      width: 58,
      height: 58,
      backgroundColor: colors.iconBackground,
      borderRadius: 18,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 12,
    },

    emptyText: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
      textAlign: 'center',
    },

    emptySubtitle: {
      color: colors.muted,
      fontSize: 12,
      textAlign: 'center',
      marginTop: 7,
      lineHeight: 18,
    },

    // Campo de quantidade
    inputContainer: {
      backgroundColor: colors.input,
      height: 60,
      borderRadius: 16,
      paddingHorizontal: 17,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },

    input: {
      flex: 1,
      marginLeft: 12,
      color: colors.text,
      fontSize: 16,
    },

    // Resumo
    summaryCard: {
      backgroundColor: colors.card,
      borderRadius: 20,
      padding: 20,
      marginTop: 30,
      borderWidth: 1,
      borderColor: colors.border,
      elevation: 2,
      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: darkMode ? 0.15 : 0.05,
      shadowRadius: 5,
    },

    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
      gap: 10,
    },

    summaryIcon: {
      width: 40,
      height: 40,
      backgroundColor: colors.iconBackground,
      borderRadius: 12,
      justifyContent: 'center',
      alignItems: 'center',
    },

    summaryTitle: {
      color: colors.title,
      fontSize: 17,
      fontWeight: 'bold',
    },

    summaryDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginBottom: 16,
    },

    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
      gap: 10,
    },

    summaryLabel: {
      color: colors.muted,
      fontSize: 14,
    },

    summaryValue: {
      color: colors.text,
      fontWeight: '600',
      fontSize: 14,
      flexShrink: 1,
      textAlign: 'right',
    },

    summaryLabelFinal: {
      color: colors.title,
      fontSize: 15,
      fontWeight: 'bold',
    },

    summaryValueGreen: {
      color: '#16A34A',
      fontSize: 20,
      fontWeight: 'bold',
    },

    // Botão confirmar
    confirmButton: {
      backgroundColor: colors.primary,
      height: 62,
      borderRadius: 17,
      marginTop: 28,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 10,
      elevation: 3,
      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 3,
      },
      shadowOpacity: darkMode ? 0.2 : 0.12,
      shadowRadius: 5,
    },

    confirmText: {
      color: '#FFFFFF',
      fontSize: 17,
      fontWeight: 'bold',
    },

  });
