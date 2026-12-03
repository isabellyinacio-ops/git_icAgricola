
import React, { useState, useEffect } from 'react';

import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../src/context/ThemeContext';
import api from '../src/services/api';

export default function SettingsScreen({ navigation, route }) {
  const { darkMode, setDarkMode, colors } = useTheme();

  const [notifications, setNotifications] = useState(true);

  const usuarioId =
    route?.params?.usuarioId ||
    route?.params?.user?.id ||
    global.usuarioLogado?.id;

  const [userData, setUserData] = useState({
    name: 'Usuário',
    email: 'E-mail não disponível',
    role: 'Operador de Estoque',
  });

  const [modalVisible, setModalVisible] = useState(false);
  const [modalType, setModalType] = useState('');

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');

  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  const [loading, setLoading] = useState(false);

  // Carrega os dados do usuário
  useEffect(() => {
    async function carregarPerfil() {
      const usuarioInicial =
        route?.params?.user || global.usuarioLogado;

      if (usuarioInicial) {
        setUserData({
          name:
            usuarioInicial.usuario ||
            usuarioInicial.name ||
            usuarioInicial.nome ||
            'Usuário',

          email:
            usuarioInicial.email ||
            'E-mail não disponível',

          role:
            usuarioInicial.role ||
            'Operador de Estoque',
        });
      }

      if (!usuarioId) return;

      try {
        const response = await api.get(
          `/profile/${usuarioId}`
        );

        if (response.data.success) {
          const usuario = response.data.user;

          setUserData({
            name: usuario.usuario,
            email: usuario.email,
            role: 'Operador de Estoque',
          });

          setNome(usuario.usuario);
          setEmail(usuario.email);
        }
      } catch (error) {
        console.log(
          'Erro ao carregar perfil:',
          error.response?.data || error.message
        );
      }
    }

    carregarPerfil();
  }, [usuarioId]);

  // Abre a janela de edição do perfil
  const handleEditProfile = () => {
    setNome(userData.name);
    setEmail(userData.email);
    setModalType('perfil');
    setModalVisible(true);
  };

  // Abre a janela de alteração de senha
  const handleChangePassword = () => {
    setSenhaAtual('');
    setNovaSenha('');
    setConfirmarSenha('');
    setModalType('senha');
    setModalVisible(true);
  };

  // Salva as alterações do perfil
  const salvarPerfil = async () => {
    if (!usuarioId) {
      Alert.alert('Erro', 'Não foi possível identificar o usuário.');
      return;
    }

    if (!nome.trim() || !email.trim()) {
      Alert.alert('Atenção', 'Preencha o nome e o e-mail.');
      return;
    }

    setLoading(true);

    try {
      const response = await api.put('/profile', {
        usuarioId,
        nome: nome.trim(),
        email: email.trim(),
      });

      if (response.data.success) {
        const usuarioAtualizado = response.data.user;

        setUserData({
          name: usuarioAtualizado.usuario,
          email: usuarioAtualizado.email,
          role: userData.role,
        });

        global.usuarioLogado = {
          ...(global.usuarioLogado || {}),
          ...usuarioAtualizado,
        };

        navigation.setParams({
          user: global.usuarioLogado,
          usuarioId,
        });

        setModalVisible(false);

        Alert.alert(
          'Sucesso',
          'Seu perfil foi atualizado!'
        );
      }
    } catch (error) {
      Alert.alert(
        'Erro ao atualizar perfil',
        error.response?.data?.message ||
          'Não foi possível atualizar seus dados.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Altera a senha do usuário
  const salvarSenha = async () => {
    if (!usuarioId) {
      Alert.alert('Erro', 'Não foi possível identificar o usuário.');
      return;
    }

    if (!senhaAtual || !novaSenha || !confirmarSenha) {
      Alert.alert('Atenção', 'Preencha todos os campos.');
      return;
    }

    if (novaSenha.length < 8) {
      Alert.alert(
        'Atenção',
        'A nova senha deve ter pelo menos 8 caracteres.'
      );
      return;
    }

    if (novaSenha !== confirmarSenha) {
      Alert.alert(
        'Atenção',
        'A nova senha e a confirmação não coincidem.'
      );
      return;
    }

    setLoading(true);

    try {
      const response = await api.put('/change-password', {
        usuarioId,
        senhaAtual,
        novaSenha,
        confirmarSenha,
      });

      if (response.data.success) {
        setModalVisible(false);

        setSenhaAtual('');
        setNovaSenha('');
        setConfirmarSenha('');

        Alert.alert(
          'Sucesso',
          'Sua senha foi alterada com sucesso!'
        );
      }
    } catch (error) {
      Alert.alert(
        'Erro ao alterar senha',
        error.response?.data?.message ||
          'Não foi possível alterar sua senha.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Sair da Conta',
      'Deseja realmente sair da aplicação?',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
        },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: () => {
            global.usuarioLogado = null;

            navigation.reset({
              index: 0,
              routes: [{ name: 'Login' }],
            });
          },
        },
      ]
    );
  };

  const handlePrivacy = () => {
    Alert.alert(
      'Privacidade e Segurança',
      'Seus dados de acesso devem ser protegidos por autenticação. Cada usuário deve visualizar somente as informações da própria conta e do próprio estoque.',
      [{ text: 'Fechar' }]
    );
  };

  const renderOption = ({
    icon,
    iconColor,
    title,
    subtitle,
    onPress,
  }) => (
    <TouchableOpacity
      style={[
        styles.menuCard,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.menuLeft}>
        <View
          style={[
            styles.optionIcon,
            { backgroundColor: colors.iconBackground },
          ]}
        >
          <Ionicons
            name={icon}
            size={22}
            color={iconColor}
          />
        </View>

        <View style={styles.optionText}>
          <Text style={[styles.menuTitle, { color: colors.text }]}>
            {title}
          </Text>

          <Text style={[styles.menuSubtitle, { color: colors.muted }]}>
            {subtitle}
          </Text>
        </View>
      </View>

      <Ionicons
        name="chevron-forward"
        size={21}
        color={colors.muted}
      />
    </TouchableOpacity>
  );

  const renderCampo = (
    label,
    value,
    onChangeText,
    placeholder,
    secure = false,
    keyboardType = 'default'
  ) => (
    <View style={styles.inputGroup}>
      <Text style={[styles.inputLabel, { color: colors.text }]}>
        {label}
      </Text>

      <TextInput
        style={[
          styles.input,
          {
            backgroundColor: colors.input || colors.card,
            borderColor: colors.border,
            color: colors.text,
          },
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder || colors.muted}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        editable={!loading}
      />
    </View>
  );

  return (
    <>
      <ScrollView
        style={[
          styles.container,
          { backgroundColor: colors.background },
        ]}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* CABEÇALHO */}
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.title }]}>
            Configurações
          </Text>

          <Text style={[styles.subtitle, { color: colors.subtitle }]}>
            Gerencie suas preferências
          </Text>
        </View>

        {/* PERFIL */}
        <View
          style={[
            styles.profileCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.avatar}>
            <Ionicons
              name="person"
              size={38}
              color="#146C43"
            />
          </View>

          <View style={styles.profileInfo}>
            <Text
              style={[styles.userName, { color: colors.text }]}
              numberOfLines={1}
            >
              {userData.name}
            </Text>

            <Text style={styles.userRole}>
              {userData.role}
            </Text>

            <Text
              style={[styles.userEmail, { color: colors.muted }]}
              numberOfLines={1}
            >
              {userData.email}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.editButton}
            onPress={handleEditProfile}
          >
            <Ionicons
              name="create-outline"
              size={22}
              color="#FFFFFF"
            />
          </TouchableOpacity>
        </View>

        {/* PREFERÊNCIAS */}
        <Text style={[styles.sectionTitle, { color: colors.title }]}>
          Preferências
        </Text>

        {/* MODO ESCURO */}
        <View
          style={[
            styles.optionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.optionLeft}>
            <View
              style={[
                styles.optionIcon,
                { backgroundColor: colors.iconBackground },
              ]}
            >
              <Ionicons
                name="moon-outline"
                size={22}
                color="#146C43"
              />
            </View>

            <View>
              <Text style={[styles.optionTitle, { color: colors.text }]}>
                Modo Escuro
              </Text>

              <Text style={[styles.optionSubtitle, { color: colors.muted }]}>
                Tema visual do aplicativo
              </Text>
            </View>
          </View>

          <Switch
            value={darkMode}
            onValueChange={setDarkMode}
            trackColor={{ false: '#CBD5CE', true: '#146C43' }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* NOTIFICAÇÕES */}
        <View
          style={[
            styles.optionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.optionLeft}>
            <View
              style={[
                styles.optionIcon,
                { backgroundColor: colors.iconBackground },
              ]}
            >
              <Ionicons
                name="notifications-outline"
                size={22}
                color="#146C43"
              />
            </View>

            <View>
              <Text style={[styles.optionTitle, { color: colors.text }]}>
                Notificações
              </Text>

              <Text style={[styles.optionSubtitle, { color: colors.muted }]}>
                Preferência de alertas
              </Text>
            </View>
          </View>

          <Switch
            value={notifications}
            onValueChange={setNotifications}
            trackColor={{ false: '#CBD5CE', true: '#146C43' }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* CONTA E SEGURANÇA */}
        <Text style={[styles.sectionTitle, { color: colors.title }]}>
          Conta e Segurança
        </Text>

        {renderOption({
          icon: 'lock-closed-outline',
          iconColor: '#146C43',
          title: 'Alterar Senha',
          subtitle: 'Atualizar suas credenciais',
          onPress: handleChangePassword,
        })}

        {renderOption({
          icon: 'shield-checkmark-outline',
          iconColor: '#146C43',
          title: 'Privacidade',
          subtitle: 'Informações sobre sua conta',
          onPress: handlePrivacy,
        })}

        {/* SAIR DA CONTA */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons
            name="log-out-outline"
            size={23}
            color="#FFFFFF"
          />

          <Text style={styles.logoutText}>
            Sair da Conta
          </Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* MODAL DE EDIÇÃO E ALTERAÇÃO DE SENHA */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.card },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.title }]}>
                {modalType === 'perfil'
                  ? 'Editar Perfil'
                  : 'Alterar Senha'}
              </Text>

              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                disabled={loading}
              >
                <Ionicons
                  name="close"
                  size={26}
                  color={colors.muted}
                />
              </TouchableOpacity>
            </View>

            {modalType === 'perfil' ? (
              <>
                {renderCampo(
                  'Nome',
                  nome,
                  setNome,
                  'Digite seu nome'
                )}

                {renderCampo(
                  'E-mail',
                  email,
                  setEmail,
                  'Digite seu e-mail',
                  false,
                  'email-address'
                )}
              </>
            ) : (
              <>
                {renderCampo(
                  'Senha atual',
                  senhaAtual,
                  setSenhaAtual,
                  'Digite sua senha atual',
                  true
                )}

                {renderCampo(
                  'Nova senha',
                  novaSenha,
                  setNovaSenha,
                  'Mínimo de 8 caracteres',
                  true
                )}

                {renderCampo(
                  'Confirmar nova senha',
                  confirmarSenha,
                  setConfirmarSenha,
                  'Digite novamente a nova senha',
                  true
                )}
              </>
            )}

            <TouchableOpacity
              style={[
                styles.saveButton,
                { opacity: loading ? 0.7 : 1 },
              ]}
              onPress={
                modalType === 'perfil'
                  ? salvarPerfil
                  : salvarSenha
              }
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveButtonText}>
                  Salvar Alterações
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => setModalVisible(false)}
              disabled={loading}
            >
              <Text style={[styles.cancelButtonText, { color: colors.muted }]}>
                Cancelar
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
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
  },

  title: {
    fontSize: 30,
    fontWeight: 'bold',
  },

  subtitle: {
    marginTop: 5,
    fontSize: 15,
  },

  profileCard: {
    borderRadius: 23,
    padding: 17,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },

  avatar: {
    width: 65,
    height: 65,
    borderRadius: 20,
    backgroundColor: '#E5F2EA',
    justifyContent: 'center',
    alignItems: 'center',
  },

  profileInfo: {
    flex: 1,
    marginLeft: 13,
  },

  userName: {
    fontSize: 17,
    fontWeight: 'bold',
  },

  userRole: {
    color: '#146C43',
    marginTop: 4,
    fontWeight: '600',
    fontSize: 13,
  },

  userEmail: {
    marginTop: 5,
    fontSize: 12,
  },

  editButton: {
    width: 42,
    height: 42,
    backgroundColor: '#146C43',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 7,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 32,
    marginBottom: 16,
  },

  optionCard: {
    borderRadius: 19,
    padding: 16,
    marginBottom: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
  },

  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },

  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 13,
  },

  optionText: {
    flex: 1,
  },

  optionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },

  optionSubtitle: {
    marginTop: 4,
    fontSize: 12,
  },

  menuCard: {
    borderRadius: 19,
    padding: 16,
    marginBottom: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
  },

  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },

  menuTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },

  menuSubtitle: {
    marginTop: 4,
    fontSize: 12,
  },

  logoutButton: {
    backgroundColor: '#C66B4E',
    height: 58,
    borderRadius: 18,
    marginTop: 25,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },

  logoutText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: 'bold',
  },

  // MODAL
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },

  modalContent: {
    borderRadius: 24,
    padding: 22,
    maxHeight: '90%',
  },

  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },

  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
  },

  inputGroup: {
    marginBottom: 17,
  },

  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },

  input: {
    height: 52,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },

  saveButton: {
    height: 54,
    backgroundColor: '#146C43',
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },

  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },

  cancelButton: {
    alignItems: 'center',
    padding: 14,
    marginTop: 5,
  },

  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
