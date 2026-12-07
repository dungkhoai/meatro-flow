// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "MeatroFlow",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "MeatroFlow", targets: ["MeatroFlow"]),
    ],
    targets: [
        .target(name: "MeatroFlow"),
    ]
)
