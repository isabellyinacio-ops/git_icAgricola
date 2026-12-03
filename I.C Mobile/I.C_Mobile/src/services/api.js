
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://10.135.40.23:3000/api',
  timeout: 10000
});

export default api;