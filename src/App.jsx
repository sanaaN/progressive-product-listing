import { Navigate, Route, Routes } from 'react-router';
import ProductDetailsPage from './features/products/ProductDetailsPage.jsx';
import ProductListingPage from './features/products/ProductListingPage.jsx';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/products" replace />} />
      <Route path="/products" element={<ProductListingPage />} />
      <Route path="/products/:id" element={<ProductDetailsPage />} />
    </Routes>
  );
}

export default App;
