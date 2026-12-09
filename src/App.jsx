import { Navigate, Route, Routes } from 'react-router';
import ProductListingPage from './features/products/ProductListingPage.jsx';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/products" replace />} />
      <Route path="/products" element={<ProductListingPage />} />
    </Routes>
  );
}

export default App;
