import { requireAuthorizedEmail } from "@/lib/authorization"
import { DashPage } from "../_components/dash-page"
import { ColorConverter } from "./_components/color-converter"
import { HashComparator } from "./_components/hash-comparator"
import { ImageCompressor } from "./_components/image-compressor"
import { JwtDecoder } from "./_components/jwt-decoder"
import { LowPolyPetsCard } from "./_components/lowpoly-pets-card"
import { PasswordGenerator } from "./_components/password-generator"
import { QrGenerator } from "./_components/qr-generator"
import { TimestampConverter } from "./_components/timestamp-converter"
import { TorrentSearch } from "./_components/torrent-search"
import { YtConverter } from "./_components/yt-converter"

export default async function UtilitiesPage() {
  // The torrent search reaches out through the box's indexers, so it is for the owner only.
  const isSuper = (await requireAuthorizedEmail()).user?.role === "super"
  return (
    <DashPage title="Utilities" note="Tools">
      <div className="space-y-3 pb-6">
        <YtConverter />
        {isSuper ? <TorrentSearch /> : null}
        {/* two stacks, not a grid: a card that grows must not leave a gap beside it */}
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            <QrGenerator />
            <HashComparator />
            <TimestampConverter />
            <JwtDecoder />
          </div>
          <div className="space-y-3">
            <LowPolyPetsCard />
            <PasswordGenerator />
            <ImageCompressor />
            <ColorConverter />
          </div>
        </div>
      </div>
    </DashPage>
  )
}
