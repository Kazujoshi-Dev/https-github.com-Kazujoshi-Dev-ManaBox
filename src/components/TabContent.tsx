import React from 'react';
import { MAIN_BINDER } from '../i18n';
import { lazyWithReload } from '../utils/lazyWithReload';
import { TabBoundary } from './ui/Loading';
import {
  CollectionItem,
  WishlistItem,
  Catalog,
  DeckItem,
  ScryfallCard,
  AppSettings,
  AuthUser
} from '../types';
import { CollectionList } from './CollectionList';

// Kolekcja jest pierwszą zakładką, więc jest w głównym pliku. Pozostałe ładują się przy pierwszym otwarciu.
const AdminPanel = lazyWithReload(() => import('./AdminPanel'));
const DeckBuilder = lazyWithReload(() => import('./DeckBuilder').then((m) => ({ default: m.DeckBuilder })), { preload: true });
const DeckList = lazyWithReload(() => import('./DeckList').then((m) => ({ default: m.DeckList })), { preload: true });
const CardSearch = lazyWithReload(() => import('./CardSearch').then((m) => ({ default: m.CardSearch })), { preload: true });
const SetTopCards = lazyWithReload(() => import('./SetTopCards').then((m) => ({ default: m.SetTopCards })), { preload: true });
const Analytics = lazyWithReload(() => import('./Analytics').then((m) => ({ default: m.Analytics })), { preload: true });
const Wishlist = lazyWithReload(() => import('./Wishlist').then((m) => ({ default: m.Wishlist })), { preload: true });
const ForSaleList = lazyWithReload(() => import('./ForSaleList').then((m) => ({ default: m.ForSaleList })), { preload: true });
const UsersList = lazyWithReload(() => import('./UsersList').then((m) => ({ default: m.UsersList })), { preload: true });
const SpoilersView = lazyWithReload(() => import('./SpoilersView').then((m) => ({ default: m.SpoilersView })), { preload: true });
const CommunityDecks = lazyWithReload(() => import('./CommunityDecks').then((m) => ({ default: m.CommunityDecks })), { preload: true });
const PriceAlerts = lazyWithReload(() => import('./PriceAlerts').then((m) => ({ default: m.PriceAlerts })), { preload: true });
const Changelog = lazyWithReload(() => import('./Changelog').then((m) => ({ default: m.Changelog })), { preload: true });

export type NavigationTab = 'collection' | 'decks' | 'community-decks' | 'search' | 'set-top' | 'price-alerts' | 'spoilers' | 'analytics' | 'wishlist' | 'for-sale' | 'users' | 'changelog' | 'admin' | 'settings';

interface TabContentProps {
  /** Zakładka „Dziennik zmian” została obejrzana (gasi kropkę „nowe”). */
  onChangelogSeen?: (latestDay: string) => void;
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  collection: CollectionItem[];
  wishlist: WishlistItem[];
  catalogs: Catalog[];
  decks: DeckItem[];
  selectedDeck: DeckItem | null;
  settings: AppSettings;
  currentUser?: AuthUser | null;

  // Deck interactions
  onSelectDeck: (deck: DeckItem) => void;
  onBackFromDeck: () => void;
  onUpdateDeck: (deck: DeckItem) => void;
  onDeleteDeck: (id: string) => void;
  onOpenCreateDeckModal: () => void;

  // Catalog interactions
  onCreateCatalog: (name: string, description?: string, color?: string, isDefault?: boolean) => Promise<Catalog | null>;
  onUpdateCatalog: (id: string, updates: Partial<Catalog>) => Promise<void>;
  onDeleteCatalog: (id: string, withCards?: boolean) => Promise<void>;
  onEmptyCatalog: (id: string) => Promise<void>;
  onListCatalogForSale?: (id: string, opts: { folderId: string | null; includeDeckCards: boolean }) => Promise<void>;
  onSetDefaultCatalog: (id: string) => Promise<void>;

  // Collection interactions
  onUpdateQuantity: (id: string, deltaNormal: number, deltaFoil: number) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onEditCollectionItem: (item: CollectionItem) => void;
  onViewCollectionItemDetails: (item: CollectionItem) => void;
  onQuickAddToCollection: (card: ScryfallCard) => void;

  // Wishlist interactions
  onAddToWishlist: (card: ScryfallCard) => Promise<void>;
  onViewWishlistItem?: (item: WishlistItem) => void;
  onRemoveFromWishlist: (id: string) => Promise<void>;
  onMoveWishlistToCollection: (item: WishlistItem) => void;

  // Card search interactions
  onSelectCard: (card: ScryfallCard) => void;
  onViewDeckCardDetails?: (card: ScryfallCard) => void;
  onOpenScannerModal?: () => void;
  onOpenImportDeck?: () => void;
  onCopyDeckToCollection?: (deck: DeckItem) => Promise<boolean>;
  onOpenCollectionImportExport?: (tab: 'export' | 'import') => void;
  onUpdateSettings?: (newSettings: AppSettings) => Promise<void> | void;
  onEditDeck?: (deck: DeckItem) => void;
  onToggleForSale?: (item: CollectionItem, customPrice?: number | null) => Promise<void> | void;
  onAddCardForSale?: (data: import('./for-sale/ForSaleAddModal').ForSaleAddData) => Promise<boolean>;
  onListFromCollection?: (item: CollectionItem, quantity: number, isFoil: boolean, salePrice: number | null, saleFolderId: string | null) => Promise<boolean>;
  onUpdateCollectionItem?: (id: string, updates: Partial<CollectionItem>) => Promise<CollectionItem | null> | void;
  /** Zmiana pozycji tylko w stanie aplikacji (foldery „Sprzedam”). */
  onPatchCollectionItems?: (ids: string[], patch: Partial<CollectionItem>) => void;
  /** Otwiera profil sprzedawcy (z mapy sprzedawców). */
  onOpenSellerProfile?: (username: string) => void;
  /** Profil do automatycznego otwarcia w zakładce Użytkownicy. */
  profileRequest?: { username: string; nonce: number } | null;
  onProfileRequestHandled?: () => void;
  /** Otwiera publiczny podgląd talii z zakładki Talie społeczności. */
  onOpenCommunityDeck?: (deckId: string) => void;
  showToast?: (message: string) => void;
}

const ActiveTab: React.FC<TabContentProps> = ({
  onChangelogSeen,
  activeTab,
  setActiveTab,
  collection,
  wishlist,
  catalogs,
  decks,
  selectedDeck,
  settings,
  currentUser,
  onSelectDeck,
  onBackFromDeck,
  onUpdateDeck,
  onDeleteDeck,
  onOpenCreateDeckModal,
  onCreateCatalog,
  onUpdateCatalog,
  onDeleteCatalog,
  onEmptyCatalog,
  onListCatalogForSale,
  onSetDefaultCatalog,
  onUpdateQuantity,
  onDeleteItem,
  onEditCollectionItem,
  onViewCollectionItemDetails,
  onQuickAddToCollection,
  onAddToWishlist,
  onViewWishlistItem,
  onRemoveFromWishlist,
  onMoveWishlistToCollection,
  onSelectCard,
  onViewDeckCardDetails,
  onOpenScannerModal,
  onOpenImportDeck,
  onCopyDeckToCollection,
  onOpenCollectionImportExport,
  onUpdateSettings,
  onEditDeck,
  onToggleForSale,
  onAddCardForSale,
  onListFromCollection,
  onUpdateCollectionItem,
  onPatchCollectionItems,
  showToast,
  onOpenSellerProfile,
  profileRequest,
  onProfileRequestHandled,
  onOpenCommunityDeck,
}) => {
  switch (activeTab) {
    case 'collection':
      return (
        <CollectionList
          collection={collection}
          settings={settings}
          catalogs={catalogs}
          decks={decks}
          onCreateCatalog={onCreateCatalog}
          onUpdateCatalog={onUpdateCatalog}
          onDeleteCatalog={onDeleteCatalog}
          onEmptyCatalog={onEmptyCatalog}
          onListCatalogForSale={onListCatalogForSale}
          onSetDefaultCatalog={onSetDefaultCatalog}
          onOpenCreateDeckModal={onOpenCreateDeckModal}
          onSelectDeck={(deck) => {
            onSelectDeck(deck);
            setActiveTab('decks');
          }}
          onUpdateQuantity={onUpdateQuantity}
          onDeleteItem={onDeleteItem}
          onEditItem={onEditCollectionItem}
          onViewCardDetails={onViewCollectionItemDetails}
          onToggleForSale={onToggleForSale}
          onAddCardForSale={onAddCardForSale}
          onOpenAddModal={() => setActiveTab('search')}
          onOpenScannerModal={onOpenScannerModal}
          onOpenImportExport={onOpenCollectionImportExport}
          onUpdateSettings={onUpdateSettings}
        />
      );

    case 'decks':
      if (selectedDeck) {
        return (
          <DeckBuilder
            deck={selectedDeck}
            collection={collection}
            decks={decks}
            settings={settings}
            onUpdateDeck={onUpdateDeck}
            onBack={onBackFromDeck}
            onViewCardDetails={onViewDeckCardDetails || onSelectCard}
            onUpdateSettings={onUpdateSettings}
            showToast={showToast}
            wishlist={wishlist}
            onAddToWishlist={onAddToWishlist}
          />
        );
      }
      return (
        <DeckList
          decks={decks}
          settings={settings}
          onSelectDeck={onSelectDeck}
          onCreateDeckClick={onOpenCreateDeckModal}
          onDeleteDeck={onDeleteDeck}
          onEditDeck={onEditDeck}
          onOpenImportDeck={onOpenImportDeck}
          onCopyToCollection={onCopyDeckToCollection}
          collection={collection}
          defaultBinder={catalogs.find((c) => c.isDefault)?.name || MAIN_BINDER}
          showToast={showToast}
        />
      );

    case 'community-decks':
      return <CommunityDecks currentUsername={currentUser?.username} onOpenDeck={(id) => onOpenCommunityDeck?.(id)} showToast={showToast} />;

    case 'search':
      return (
        <CardSearch
          settings={settings}
          onSelectCard={onSelectCard}
        />
      );

    case 'set-top':
      return (
        <SetTopCards
          settings={settings}
          onSelectCard={onSelectCard}
          onAddToCollection={onQuickAddToCollection}
          onAddToWishlist={onAddToWishlist}
        />
      );

    case 'price-alerts':
      return <PriceAlerts settings={settings} collection={collection} wishlist={wishlist} onSelectCard={onSelectCard} />;

    case 'spoilers':
      return <SpoilersView onAddToWishlist={onAddToWishlist} />;

    case 'analytics':
      return (
        <Analytics
          collection={collection}
          settings={settings}
          onViewCardDetails={onViewCollectionItemDetails}
        />
      );

    case 'wishlist':
      return (
        <Wishlist
          wishlist={wishlist}
          settings={settings}
          onRemoveFromWishlist={onRemoveFromWishlist}
          onMoveToCollection={onMoveWishlistToCollection}
          onOpenSearchTab={() => setActiveTab('search')}
          onViewCardDetails={onSelectCard}
          onViewWishlistItem={onViewWishlistItem}
          currentUser={currentUser || null}
          showToast={showToast}
          onOpenSellerProfile={onOpenSellerProfile}
        />
      );

    case 'for-sale':
      return (
        <ForSaleList
          collection={collection}
          settings={settings}
          currentUser={currentUser || null}
          onToggleForSale={onToggleForSale || (() => {})}
          onUpdateCollectionItem={onUpdateCollectionItem || (() => {})}
          onPatchCollectionItems={onPatchCollectionItems}
          onViewCardDetails={onViewCollectionItemDetails}
          onGoToCollection={() => setActiveTab('collection')}
          showToast={showToast}
          onOpenSellerProfile={onOpenSellerProfile}
          onListFromCollection={onListFromCollection}
          onAddCardForSale={onAddCardForSale}
        />
      );

    case 'changelog':
      return <Changelog onSeen={onChangelogSeen} />;

    case 'admin':
      if (!currentUser?.isAdmin) return null;
      return <AdminPanel currentUser={currentUser} showToast={showToast} />;

    case 'users':
      return (
        <UsersList
          settings={settings}
          currentUser={currentUser}
          onViewCardDetails={onViewDeckCardDetails || onSelectCard}
          showToast={showToast}
          profileRequest={profileRequest}
          onProfileRequestHandled={onProfileRequestHandled}
        />
      );

    default:
      return null;
  }
};

export const TabContent: React.FC<TabContentProps> = (props) => (
  <TabBoundary>
    <ActiveTab {...props} />
  </TabBoundary>
);
