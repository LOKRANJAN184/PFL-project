{-# LANGUAGE OverloadedStrings #-}
{-# LANGUAGE DeriveGeneric #-}
{-# LANGUAGE DuplicateRecordFields #-}

import Web.Scotty
import Data.Aeson (FromJSON, ToJSON(..), decode, encode, object, (.=))
import GHC.Generics (Generic)
import qualified Data.ByteString.Lazy as B
import qualified Data.Text.Lazy as T
import Control.Monad.IO.Class (liftIO)
import Network.HTTP.Types (status401, status400)
import System.Directory (doesFileExist)
import Data.List (find)

-- User data model
data User = User
    { username :: T.Text
    , password :: T.Text
    } deriving (Show, Generic)

instance FromJSON User
instance ToJSON User

data AuthResponse = AuthResponse
    { authSuccess  :: Bool
    , authMessage  :: T.Text
    , authToken    :: Maybe T.Text
    , authUsername :: Maybe T.Text
    } deriving (Show, Generic)

instance ToJSON AuthResponse where
  toJSON (AuthResponse s m t u) = object
    [ "success"  .=(s :: Bool)
    , "message"  .=(m :: T.Text)
    , "token"    .=(t :: Maybe T.Text)
    , "username" .=(u :: Maybe T.Text)
    ]

-- Helper to read users from JSON
readUsers :: IO [User]
readUsers = do
    exists <- doesFileExist "users.json"
    if exists
        then do
            content <- B.readFile "users.json"
            case decode content of
                Just users -> return users
                Nothing    -> return []
        else return []

-- Helper to write users to JSON
writeUsers :: [User] -> IO ()
writeUsers users = B.writeFile "users.json" (encode users)

data CompressRequest = CompressRequest
    { dataPoints :: [Double]
    } deriving (Show, Generic)

instance FromJSON CompressRequest

data CompressResponse = CompressResponse
    { original :: [Double]
    , reconstructed :: [Double]
    , loss :: Double
    } deriving (Show, Generic)

instance ToJSON CompressResponse

-- Simple simulation of "compression" (denoising)
denoise :: [Double] -> [Double]
denoise xs = map (\x -> if abs x > 1.2 then x * 0.7 else x * 0.95) xs 

-- Auth middle-ware simulation
authGate :: ActionM () -> ActionM ()
authGate action = do
    cookies <- header "Cookie"
    case cookies of
        Just c | "auth_token=fake-jwt-token" `T.isInfixOf` c -> action
        _ -> redirect "/auth"

main :: IO ()
main = scotty 3000 $ do
    -- Serve static files (CSS, JS)
    get "/style.css" $ file "style.css"
    get "/script.js" $ file "script.js"

    -- Serve HTML pages
    get "/auth" $ file "auth.html"
    
    get "/" $ authGate $ file "index.html"
    get "/app" $ authGate $ file "index.html"

    -- API: Login
    post "/api/login" $ do
        inputUser <- jsonData :: ActionM User
        users <- liftIO readUsers
        case find (\u -> username u == username inputUser && password u == password inputUser) users of
            Just u -> do
                setHeader "Set-Cookie" "auth_token=fake-jwt-token; Path=/; HttpOnly"
                json $ AuthResponse True "Login successful!" (Just "fake-jwt-token") (Just $ username u)
            Nothing -> do
                status status401
                json $ AuthResponse False "Invalid username or password" Nothing Nothing

    -- API: Signup
    post "/api/signup" $ do
        newUser <- jsonData :: ActionM User
        users <- liftIO readUsers
        if any (\u -> username u == username newUser) users
            then do
                status status400
                json $ AuthResponse False "Username already exists" Nothing Nothing
            else do
                liftIO $ writeUsers (newUser : users)
                json $ AuthResponse True "User created successfully! Please login." Nothing (Just $ username newUser)

    -- API: Compress (Post-login feature)
    post "/api/compress" $ do
        req <- jsonData :: ActionM CompressRequest
        let originalData = dataPoints req
        let reconstructedData = denoise originalData
        let totalLoss = sum (zipWith (\o r -> (o - r) ** 2) originalData reconstructedData) / fromIntegral (length originalData)
        json $ CompressResponse originalData reconstructedData totalLoss
