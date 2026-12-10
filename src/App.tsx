import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { PublicLayout } from '@/components/PublicLayout'
import { AdminLayout } from '@/components/AdminLayout'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RequireSession } from '@/components/RequireSession'
import { Home } from '@/pages/Home'
import { Login } from '@/pages/Login'
import { MatchDetail } from '@/pages/public/MatchDetail'
import { SearchPage } from '@/pages/public/SearchPage'
import { PlayerCompare } from '@/pages/public/PlayerCompare'
import { CoachCompare } from '@/pages/public/CoachCompare'
import { HeadToHead } from '@/pages/public/HeadToHead'
import { CompareHub } from '@/pages/public/CompareHub'
import { OnThisDayPage } from '@/pages/public/OnThisDay'
import { MediaArchivePage } from '@/pages/public/MediaArchive'
import { CompletenessPage } from '@/pages/public/Completeness'
import { AdvancedSearchPage } from '@/pages/public/AdvancedSearch'
import {
  AllTimeTablePage,
  EncyclopediaHub,
  RecordsEncyclopedia,
} from '@/pages/public/encyclopedia'
import {
  EventsEncyclopedia,
  FinalsEncyclopedia,
  InterimCoachesEncyclopedia,
  ProsEncyclopedia,
  ShirtsEncyclopedia,
  TransfersEncyclopedia,
} from '@/pages/public/encyclopedia2'
import {
  DerbiesPage,
  DerbyDetail,
  FamiliesPage,
  HistoricalClubsPage,
} from '@/pages/public/encyclopedia3'
import { StatisticsCenter } from '@/pages/public/Statistics'
import { RecordsPage } from '@/pages/public/records'
import {
  SeasonsPage,
  SeasonDetail,
  SourcesPage,
  ExternalPage,
  StadiumsPage,
} from '@/pages/public/browse'
import { ClubsPage, NationalTeamsPage } from '@/pages/public/pages'
import { TeamDetail } from '@/pages/public/team'
import {
  CompetitionsPage,
  CompetitionDetail,
  CompetitionSeasonDetail,
} from '@/pages/public/tournament'
import { PlayerDetail } from '@/pages/public/player'
import { PlayersPage } from '@/pages/public/playersIndex'
import { CoachesPage, CoachDetail } from '@/pages/public/coach'
import { RefereesPage, RefereeDetail } from '@/pages/public/referee'
import {
  StadiumDetail,
  CityDetail,
  CountryDetail,
  CountriesPage,
} from '@/pages/public/venue'
import { NotFound } from '@/pages/NotFound'
import { Dashboard } from '@/pages/admin/Dashboard'
import { TeamsList } from '@/pages/admin/TeamsList'
import { TeamForm } from '@/pages/admin/TeamForm'
import { MatchesList } from '@/pages/admin/MatchesList'
import { MatchEditPage, MatchForm } from '@/pages/admin/MatchForm'
import { ReviewQueue } from '@/pages/admin/ReviewQueue'
import { ExportPage } from '@/pages/admin/ExportPage'
import { RankingsAdmin } from '@/pages/admin/RankingsAdmin'
import { HeritageAdmin } from '@/pages/admin/HeritageAdmin'
import { MediaAdmin } from '@/pages/admin/MediaAdmin'
import { QualityAdmin } from '@/pages/admin/QualityAdmin'
import { ImportPage } from '@/pages/admin/ImportPage'
import { BackupPage } from '@/pages/admin/BackupPage'
import { BulkMatches } from '@/pages/admin/BulkMatches'
import { EditionGroupsAdmin } from '@/pages/admin/EditionGroupsAdmin'
import { ManualRecordsAdmin } from '@/pages/admin/ManualRecordsAdmin'
import {
  PlayersList,
  PlayerForm,
  CoachesList,
  CoachForm,
  RefereesList,
  RefereeForm,
  StadiumsList,
  StadiumForm,
  CompetitionsList,
  CompetitionForm,
  SeasonsList,
  SeasonForm,
  SourcesList,
  SourceForm,
} from '@/pages/admin/entities'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Login is the only route reachable without a session. */}
        <Route path="/login" element={<Login />} />

        {/* Everything else requires an authenticated account. */}
        <Route element={<RequireSession />}>
          {/* Browse (any logged-in account) */}
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="clubs" element={<ClubsPage />} />
            <Route path="clubs/:id" element={<TeamDetail />} />
            <Route path="national-teams" element={<NationalTeamsPage />} />
            <Route path="seasons" element={<SeasonsPage />} />
            <Route path="competitions" element={<CompetitionsPage />} />
            <Route path="competitions/:id" element={<CompetitionDetail />} />
            <Route path="seasons/:id" element={<SeasonDetail />} />
            <Route
              path="competition-seasons/:id"
              element={<CompetitionSeasonDetail />}
            />
            <Route path="sources" element={<SourcesPage />} />
            <Route path="external" element={<ExternalPage />} />
            <Route path="head-to-head" element={<HeadToHead />} />
            <Route path="compare" element={<CompareHub />} />
            <Route path="on-this-day" element={<OnThisDayPage />} />
            <Route path="archive" element={<MediaArchivePage />} />
            <Route path="completeness" element={<CompletenessPage />} />
            <Route path="search/advanced" element={<AdvancedSearchPage />} />
            <Route path="encyclopedia" element={<EncyclopediaHub />} />
            <Route
              path="encyclopedia/records"
              element={<RecordsEncyclopedia />}
            />
            <Route
              path="encyclopedia/all-time-table"
              element={<AllTimeTablePage />}
            />
            <Route
              path="encyclopedia/finals"
              element={<FinalsEncyclopedia />}
            />
            <Route
              path="encyclopedia/events"
              element={<EventsEncyclopedia />}
            />
            <Route
              path="encyclopedia/transfers"
              element={<TransfersEncyclopedia />}
            />
            <Route
              path="encyclopedia/professionals"
              element={<ProsEncyclopedia />}
            />
            <Route
              path="encyclopedia/shirts"
              element={<ShirtsEncyclopedia />}
            />
            <Route
              path="encyclopedia/interim-coaches"
              element={<InterimCoachesEncyclopedia />}
            />
            <Route path="encyclopedia/derbies" element={<DerbiesPage />} />
            <Route path="encyclopedia/derbies/:id" element={<DerbyDetail />} />
            <Route path="encyclopedia/families" element={<FamiliesPage />} />
            <Route
              path="encyclopedia/historical-clubs"
              element={<HistoricalClubsPage />}
            />
            <Route path="statistics" element={<StatisticsCenter />} />
            <Route path="records" element={<RecordsPage />} />
            <Route path="coaches" element={<CoachesPage />} />
            <Route path="coaches/compare" element={<CoachCompare />} />
            <Route path="coaches/:id" element={<CoachDetail />} />
            <Route path="referees" element={<RefereesPage />} />
            <Route path="referees/:id" element={<RefereeDetail />} />
            <Route path="stadiums" element={<StadiumsPage />} />
            <Route path="stadiums/:id" element={<StadiumDetail />} />
            <Route path="cities/:name" element={<CityDetail />} />
            <Route path="countries" element={<CountriesPage />} />
            <Route path="countries/:code" element={<CountryDetail />} />
            <Route path="players" element={<PlayersPage />} />
            <Route path="players/compare" element={<PlayerCompare />} />
            <Route path="players/:id" element={<PlayerDetail />} />
            <Route path="matches/:id" element={<MatchDetail />} />
          </Route>

          {/* Admin (editor/admin only) */}
          <Route element={<ProtectedRoute />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="teams" element={<TeamsList />} />
              <Route path="teams/new" element={<TeamForm />} />
              <Route path="teams/:id/edit" element={<TeamForm />} />
              <Route path="matches" element={<MatchesList />} />
              <Route path="matches/new" element={<MatchForm />} />
              <Route path="matches/bulk" element={<BulkMatches />} />
              <Route
                path="editions/:csId/groups"
                element={<EditionGroupsAdmin />}
              />
              <Route path="matches/:id/edit" element={<MatchEditPage />} />
              <Route path="players" element={<PlayersList />} />
              <Route path="players/new" element={<PlayerForm />} />
              <Route path="players/:id/edit" element={<PlayerForm />} />
              <Route path="coaches" element={<CoachesList />} />
              <Route path="coaches/new" element={<CoachForm />} />
              <Route path="coaches/:id/edit" element={<CoachForm />} />
              <Route path="referees" element={<RefereesList />} />
              <Route path="referees/new" element={<RefereeForm />} />
              <Route path="referees/:id/edit" element={<RefereeForm />} />
              <Route path="stadiums" element={<StadiumsList />} />
              <Route path="stadiums/new" element={<StadiumForm />} />
              <Route path="stadiums/:id/edit" element={<StadiumForm />} />
              <Route path="competitions" element={<CompetitionsList />} />
              <Route path="competitions/new" element={<CompetitionForm />} />
              <Route
                path="competitions/:id/edit"
                element={<CompetitionForm />}
              />
              <Route path="seasons" element={<SeasonsList />} />
              <Route path="seasons/new" element={<SeasonForm />} />
              <Route path="seasons/:id/edit" element={<SeasonForm />} />
              <Route path="sources" element={<SourcesList />} />
              <Route path="sources/new" element={<SourceForm />} />
              <Route path="sources/:id/edit" element={<SourceForm />} />
              <Route path="review" element={<ReviewQueue />} />
              <Route path="rankings" element={<RankingsAdmin />} />
              <Route path="heritage" element={<HeritageAdmin />} />
              <Route path="media" element={<MediaAdmin />} />
              <Route path="quality" element={<QualityAdmin />} />
              <Route path="import" element={<ImportPage />} />
              <Route path="backup" element={<BackupPage />} />
              <Route path="records" element={<ManualRecordsAdmin />} />
              <Route path="export" element={<ExportPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="/404" element={<NotFound />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
